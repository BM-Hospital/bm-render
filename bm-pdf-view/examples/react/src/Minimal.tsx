/**
 * The smallest headless viewer, as in the bm-pdf-view README: `?demo=minimal`.
 */
import { Viewer, DocumentGate } from '@bm-pdf-view/react/runtime';
import type { OpenInput } from '@bm-pdf-view/react/runtime';
import { Stage, stagePlugin, useStage, useStageState } from '@bm-pdf-view/react/stage';
import { RenderLayer, renderPlugin } from '@bm-pdf-view/react/render';
import { localEngine } from 'bm-pdf-view/engine';

// Created synchronously; PDFium boots in a worker on first use.
const engine = localEngine();
const plugins = [stagePlugin(), renderPlugin()];

const ebook = async (): Promise<OpenInput> => {
  const response = await fetch('/ebook.pdf');
  return { kind: 'bytes', id: 'ebook', bytes: new Uint8Array(await response.arrayBuffer()) };
};

function ZoomControls() {
  const stage = useStage();
  const { zoomLevel } = useStageState();
  return (
    <div>
      <button onClick={() => stage.zoomOut()}>−</button>
      <span>{Math.round(zoomLevel * 100)}%</span>
      <button onClick={() => stage.zoomIn()}>+</button>
    </div>
  );
}

export function Minimal() {
  return (
    <Viewer engine={engine} plugins={plugins} initialDocuments={[{ source: ebook }]}>
      <DocumentGate fallback={<p>Loading…</p>}>
        <ZoomControls />
        <Stage style={{ height: 'calc(100vh - 40px)' }}>{() => <RenderLayer />}</Stage>
      </DocumentGate>
    </Viewer>
  );
}
