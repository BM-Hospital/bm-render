import {
  AbortablePromise,
  CONTINUOUS_RENDER_POLICY,
  EngineError,
  EngineErrorCode,
  createPageImageHandle,
  renderTransform,
  wirePack,
  type EngineRenderPolicy,
  type PageImageBlobSource,
  type PageImageOptions,
  type PageRenderImage,
  type PageRenderOptions,
  type PageRenderRaster,
  type RawPageRenderService,
  type PageRef,
  checkImageQuality,
  checkRenderUsage,
  resolvePageLayers,
} from '@bm-pdf-view/engine-core/runtime';

import type { LocalImageEncoder } from '../render/BrowserImageEncoder';
import { assertFullPageOnLattice, withRenderBudget } from '../render/renderPolicyGuard';
import type { ScopeGuard } from '../scope';
import type { JobId, WorkerResultPayload } from '../worker/protocol';
import type { JobQueue } from '../worker/WorkerQueue';

interface DocClosedView {
  isClosed(): boolean;
}

export class LocalPageRenderService implements RawPageRenderService {
  constructor(
    private readonly docId: string,
    private readonly ref: PageRef,
    private readonly queue: JobQueue,
    private readonly view: DocClosedView,
    private readonly encoder: LocalImageEncoder,
    private readonly guard: ScopeGuard,
    private readonly policy: EngineRenderPolicy = CONTINUOUS_RENDER_POLICY,
  ) {}

  raw(options?: PageRenderOptions): AbortablePromise<PageRenderRaster> {
    if (this.view.isClosed()) {
      return AbortablePromise.rejectReason(
        new EngineError(EngineErrorCode.DocNotOpen, `document not open: ${this.docId}`),
      );
    }
    // Cloud parity: each kind of picture needs its own right and no other
    // (`doc.render` on screen, `doc.render.thumbnail` for a thumbnail, the
    // print right of its DPI for print), and a picture draws the annotations
    // and form fields the caller may read. image() flows through raw() so the
    // checks here cover both.
    // Deployment render policy (localEngine({ renderPolicy })): an
    // enforced lattice rejects off-lattice full-page renders exactly like
    // the enforcing server, and the policy's pixel budget rides into the
    // worker either way. Both are the identity under the default
    // `continuous` policy. Print pictures and thumbnails have their own
    // sizes, off the lattice, as on the server.
    let layers: ReturnType<typeof resolvePageLayers>;
    try {
      checkRenderUsage(options, {
        render: this.guard.can('doc.render'),
        thumbnail: this.guard.can('doc.render.thumbnail'),
        print: this.guard.can('doc.print'),
        printHigh: this.guard.can('doc.print.high'),
      });
      layers = resolvePageLayers(options, {
        annotations: this.guard.can('doc.annotate.read'),
        formFields: this.guard.can('doc.forms.read'),
      });
      if (options?.usage !== 'print' && options?.viewport?.kind !== 'thumbnail') {
        assertFullPageOnLattice(this.policy, options);
      }
    } catch (err) {
      return AbortablePromise.rejectReason(err);
    }
    const effectiveOptions = withRenderBudget(this.policy, { ...options, ...layers });
    const docId = this.docId;
    const ref = this.ref;
    const target = options?.target;
    const submission = this.queue.enqueue<WorkerResultPayload>({
      buildPack: (jobId: JobId) =>
        wirePack({
          kind: 'pages.render',
          effect: 'read',
          jobId,
          docId,
          page: ref,
          options: effectiveOptions,
        }),
      // A tile is about its part of the page: off screen, it ranks as near.
      ...(target?.kind === 'rect' ? { region: target.rect } : {}),
    });
    return AbortablePromise.run<PageRenderRaster>(async (signal) => {
      const onAbort = () => submission.abort(signal.reason);
      if (signal.aborted) onAbort();
      else signal.addEventListener('abort', onAbort, { once: true });
      // Detach once settled: a cached picture keeps its task (and so this
      // signal) alive, and the listener would keep the submission and its raw
      // pixels with it — a second, full-size copy of every cached page.
      let payload: WorkerResultPayload;
      try {
        payload = await submission;
      } finally {
        signal.removeEventListener('abort', onAbort);
      }
      if (payload.tag !== 'pages.render') {
        throw new EngineError(EngineErrorCode.WireFormat, `unexpected payload tag: ${payload.tag}`);
      }
      const { raster, area } = payload;
      return {
        ...raster,
        transform: renderTransform(area, options?.rotation ?? 0, raster.width, raster.height),
      };
    });
  }

  image(options: PageImageOptions = {}): AbortablePromise<PageRenderImage> {
    return AbortablePromise.run<PageRenderImage>(async (signal) => {
      checkImageQuality(options.quality);
      const raw = this.raw(options);
      const onAbort = () => raw.abort(signal.reason);
      if (signal.aborted) onAbort();
      else signal.addEventListener('abort', onAbort, { once: true });
      let raster: PageRenderRaster;
      try {
        raster = await raw;
      } finally {
        // As in raw(): the listener would keep the raw pixels alive with the picture.
        signal.removeEventListener('abort', onAbort);
      }
      if (signal.aborted)
        throw new EngineError(EngineErrorCode.Aborted, 'page image render aborted');
      const result = await this.encoder.encode(raster, options, signal);
      if (result.source.kind !== 'bytes') {
        throw new EngineError(
          EngineErrorCode.WireFormat,
          'local page image handle expected a byte source',
        );
      }
      const handle = createPageImageHandle(
        result,
        blobSourceOf(result.source.bytes, result.mimeType),
      );
      return { ...handle, transform: raster.transform };
    });
  }
}

/**
 * The handle's blob source. Built out here, not inline in `image()`: a closure
 * there would share that call's scope, and with it the raw raster, for as long
 * as the picture is cached.
 */
function blobSourceOf(bytes: Uint8Array, mimeType: string): PageImageBlobSource {
  return {
    async blob() {
      return new Blob([copyToExactArrayBuffer(bytes)], { type: mimeType });
    },
  };
}

function copyToExactArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  // The encoders hand over a buffer of exactly the image (a Blob copies its
  // parts anyway): take it as it is rather than copying the pixels twice.
  if (
    bytes.byteOffset === 0 &&
    bytes.buffer instanceof ArrayBuffer &&
    bytes.byteLength === bytes.buffer.byteLength
  ) {
    return bytes.buffer;
  }
  const body = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(body).set(bytes);
  return body;
}
