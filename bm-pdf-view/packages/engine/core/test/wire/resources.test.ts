import { describe, expect, it } from 'vitest';
import { permissionFlagsOf, PDF_BITS } from '../../src/auth/scope';
import { checkResourceAccess, DOC_RESOURCES, type DocResourceId } from '../../src/wire/resources';
import {
  PAGE_PICTURES,
  PAGE_PRINT_FAMILIES,
  PAGE_RENDER_FAMILIES,
  PAGE_THUMBNAIL_FAMILIES,
  pagePictureOf,
} from '../../src/wire/renderFamilies';

const NO_BITS = permissionFlagsOf(null);
const BIT5 = permissionFlagsOf(PDF_BITS.COPY);
const BIT6 = permissionFlagsOf(PDF_BITS.ANNOTATE_FILL);

describe('DOC_RESOURCES — structural invariants', () => {
  it('every entry has matching id and key', () => {
    for (const [key, descriptor] of Object.entries(DOC_RESOURCES)) {
      expect(descriptor.id).toBe(key);
    }
  });

  it('every entry has a non-empty path pattern', () => {
    for (const r of Object.values(DOC_RESOURCES)) {
      expect(r.pathPattern.length).toBeGreaterThan(0);
      expect(r.pathPattern).toMatch(/^\/v1\/docs\//);
    }
  });

  it('resolvePathPattern substitutes docId and layerName', () => {
    for (const r of Object.values(DOC_RESOURCES)) {
      const resolved = r.resolvePathPattern('doc_123', 'mylayer');
      expect(resolved).toContain('doc_123');
      expect(resolved).not.toContain('{docId}');
      expect(resolved).not.toContain('{layerName}');
    }
  });

  it('origin routes are not cacheable', () => {
    for (const r of Object.values(DOC_RESOURCES)) {
      if (r.routeKind === 'origin') expect(r.cdnCacheable).toBe(false);
    }
  });

  it('head and download-current are origin/not-cacheable', () => {
    expect(DOC_RESOURCES.head.routeKind).toBe('origin');
    expect(DOC_RESOURCES.head.cdnCacheable).toBe(false);
    expect(DOC_RESOURCES['download-current'].routeKind).toBe('origin');
    expect(DOC_RESOURCES['download-current'].cdnCacheable).toBe(false);
  });

  it('manifest, page-*, layer-page-*, layer-manifest, annotations-read, download-versioned are versioned/cacheable', () => {
    const cacheable: DocResourceId[] = [
      'manifest',
      'layer-manifest',
      'page-render',
      'layer-page-render',
      'page-text',
      'layer-page-text',
      'page-geometry',
      'layer-page-geometry',
      'annotations-read',
      'layer-attachments',
      'layer-attachment-files',
      'download-versioned',
    ];
    for (const id of cacheable) {
      expect(DOC_RESOURCES[id].routeKind).toBe('versioned-read');
      expect(DOC_RESOURCES[id].cdnCacheable).toBe(true);
    }
  });

  it('layer-page-* variants share the capability gate of their doc-level cousin', () => {
    expect(DOC_RESOURCES['layer-manifest'].requirement).toEqual(DOC_RESOURCES.manifest.requirement);
    expect(DOC_RESOURCES['layer-page-render'].requirement).toEqual(
      DOC_RESOURCES['page-render'].requirement,
    );
    expect(DOC_RESOURCES['layer-page-text'].requirement).toEqual(
      DOC_RESOURCES['page-text'].requirement,
    );
    expect(DOC_RESOURCES['layer-page-geometry'].requirement).toEqual(
      DOC_RESOURCES['page-geometry'].requirement,
    );
  });
});

describe('DOC_RESOURCES — capability mapping', () => {
  it('head requires doc.open', () => {
    expect(DOC_RESOURCES.head.requirement).toEqual({
      kind: 'single',
      capability: 'doc.open',
    });
  });

  it('manifest requires doc.open', () => {
    expect(DOC_RESOURCES.manifest.requirement).toEqual({
      kind: 'single',
      capability: 'doc.open',
    });
  });

  it('page-render requires doc.render', () => {
    expect(DOC_RESOURCES['page-render'].requirement).toEqual({
      kind: 'single',
      capability: 'doc.render',
    });
  });

  it('page-text requires doc.text.copy (NOT doc.text.search)', () => {
    expect(DOC_RESOURCES['page-text'].requirement).toEqual({
      kind: 'single',
      capability: 'doc.text.copy',
    });
  });

  it('page-geometry requires doc.text.select (NOT doc.text.search)', () => {
    expect(DOC_RESOURCES['page-geometry'].requirement).toEqual({
      kind: 'single',
      capability: 'doc.text.select',
    });
  });

  it('annotations-read requires doc.annotate.read', () => {
    expect(DOC_RESOURCES['annotations-read'].requirement).toEqual({
      kind: 'single',
      capability: 'doc.annotate.read',
    });
  });

  it('both download variants require doc.download', () => {
    expect(DOC_RESOURCES['download-current'].requirement).toEqual({
      kind: 'single',
      capability: 'doc.download',
    });
    expect(DOC_RESOURCES['download-versioned'].requirement).toEqual({
      kind: 'single',
      capability: 'doc.download',
    });
  });
});

describe('checkResourceAccess', () => {
  it('wildcard scope grants every resource', () => {
    for (const id of Object.keys(DOC_RESOURCES) as DocResourceId[]) {
      expect(checkResourceAccess(id, ['*'], NO_BITS)).toBe(true);
    }
  });

  it('empty scope grants nothing (deny by default)', () => {
    for (const id of Object.keys(DOC_RESOURCES) as DocResourceId[]) {
      expect(checkResourceAccess(id, [], NO_BITS)).toBe(false);
    }
  });

  it('explicit doc.open grants head and manifest but not page-render', () => {
    expect(checkResourceAccess('head', ['doc.open'], NO_BITS)).toBe(true);
    expect(checkResourceAccess('manifest', ['doc.open'], NO_BITS)).toBe(true);
    expect(checkResourceAccess('page-render', ['doc.open'], NO_BITS)).toBe(false);
  });

  it('pdf.permissions + copy grants page-text and page-geometry', () => {
    expect(checkResourceAccess('page-text', ['pdf.permissions'], BIT5)).toBe(true);
    expect(checkResourceAccess('page-geometry', ['pdf.permissions'], BIT5)).toBe(true);
  });

  it('pdf.permissions always grants head + manifest + page-render', () => {
    // doc.open and doc.render are always-on under pdf.permissions
    expect(checkResourceAccess('head', ['pdf.permissions'], NO_BITS)).toBe(true);
    expect(checkResourceAccess('manifest', ['pdf.permissions'], NO_BITS)).toBe(true);
    expect(checkResourceAccess('page-render', ['pdf.permissions'], NO_BITS)).toBe(true);
  });

  it('pdf.permissions does NOT grant cloud-only resources without explicit cap', () => {
    expect(checkResourceAccess('download-current', ['pdf.permissions'], BIT5)).toBe(false);
    expect(checkResourceAccess('download-versioned', ['pdf.permissions'], BIT5)).toBe(false);
  });

  it('annotations-read granted via doc.annotate.read alone', () => {
    expect(checkResourceAccess('annotations-read', ['doc.annotate.read'], NO_BITS)).toBe(true);
  });

  it('annotations-read granted via doc.annotate.modify (implication)', () => {
    expect(checkResourceAccess('annotations-read', ['doc.annotate.modify'], NO_BITS)).toBe(true);
  });

  it('annotations-read granted via collab scope (implication)', () => {
    expect(checkResourceAccess('annotations-read', ['annotations:update:self'], NO_BITS)).toBe(
      true,
    );
  });

  it('annotations-read granted via pdf.permissions + modifyAnnotations', () => {
    expect(checkResourceAccess('annotations-read', ['pdf.permissions'], BIT6)).toBe(true);
  });
});

describe('DOC_RESOURCES — pathPrefix invariants (anti-drift)', () => {
  it("every resource's pathPrefix is the literal-prefix of its pathPattern", () => {
    // The signer treats pathPrefix as the authority boundary for CDN
    // signing. If pathPattern and pathPrefix ever drift, the CDN
    // would authorize either too much (security gap) or too little
    // (broken cache). This test pins them together: pathPrefix must
    // equal pathPattern up to the first `*`.
    for (const r of Object.values(DOC_RESOURCES)) {
      const wildcardIdx = r.pathPattern.indexOf('*');
      const expectedPrefix =
        wildcardIdx === -1 ? r.pathPattern : r.pathPattern.slice(0, wildcardIdx);
      expect(r.pathPrefix, `pathPrefix drifted for ${r.id}`).toBe(expectedPrefix);
    }
  });

  it('resolvePathPrefix and resolvePathPattern produce values whose prefix relationship matches', () => {
    for (const r of Object.values(DOC_RESOURCES)) {
      const pattern = r.resolvePathPattern('doc_X', 'myLayer');
      const prefix = r.resolvePathPrefix('doc_X', 'myLayer');
      const wildcardIdx = pattern.indexOf('*');
      const derived = wildcardIdx === -1 ? pattern : pattern.slice(0, wildcardIdx);
      expect(prefix, `resolved prefix drifted for ${r.id}`).toBe(derived);
    }
  });

  it('every cacheable resource has a DISTINCT pathPrefix (so prefix-matching CDNs can enforce per-resource scope)', () => {
    // Each cacheable resource lives at its own prefix. Two resources
    // sharing a prefix would mean a prefix-matching CDN (Bunny / Cloud
    // CDN / Azure FD) couldn't tell them apart at the edge.
    const cacheablePrefixes = Object.values(DOC_RESOURCES)
      .filter((r) => r.cdnCacheable)
      .map((r) => r.resolvePathPrefix('doc_X', 'myLayer'));
    const unique = new Set(cacheablePrefixes);
    expect(unique.size).toBe(cacheablePrefixes.length);
  });

  it("no cacheable resource's prefix opens another resource's URLs", () => {
    // A prefix-signed token opens every URL under its prefix, so a cacheable
    // prefix must not be the start of another resource's prefix: the edge
    // would serve that resource to a session its own requirement refuses
    // (a session without doc.download, say, or without doc.render).
    const resources = Object.values(DOC_RESOURCES);
    for (const signed of resources.filter((r) => r.cdnCacheable)) {
      const prefix = signed.resolvePathPrefix('doc_X', 'myLayer');
      for (const other of resources) {
        if (other === signed) continue;
        expect(
          other.resolvePathPrefix('doc_X', 'myLayer').startsWith(prefix),
          `${signed.id}'s prefix would open ${other.id}`,
        ).toBe(false);
      }
    }
  });
});

describe('thumbnails', () => {

  it('a thumbnail needs doc.render.thumbnail and the rights to read what it draws', () => {
    for (const picture of Object.values(PAGE_THUMBNAIL_FAMILIES)) {
      const reads = PAGE_RENDER_FAMILIES[picture.family].needs.filter((s) => s !== 'doc.render');
      const needs = ['doc.render.thumbnail', ...reads];
      expect([...picture.needs].sort()).toEqual([...needs].sort());
      for (const id of [picture.resource, picture.layerResource]) {
        expect(checkResourceAccess(id, needs, NO_BITS)).toBe(true);
        // doc.render includes the thumbnails.
        expect(checkResourceAccess(id, ['doc.render', ...reads], NO_BITS)).toBe(true);
        for (const missing of needs) {
          expect(
            checkResourceAccess(
              id,
              needs.filter((s) => s !== missing),
              NO_BITS,
            ),
          ).toBe(false);
        }
      }
    }
  });

  it('a thumbnail is the picture a thumbnail viewport asks for', () => {
    const layers = { includeAnnotations: true, includeFormFields: false };
    expect(pagePictureOf(layers, { viewport: { kind: 'thumbnail' } })).toBe(
      PAGE_THUMBNAIL_FAMILIES.annotations,
    );
    expect(pagePictureOf(layers, { viewport: { kind: 'width', width: 512 } })).toBe(
      PAGE_RENDER_FAMILIES.annotations,
    );
    expect(pagePictureOf(layers, { usage: 'print', viewport: { kind: 'dpi', dpi: 150 } })).toBe(
      PAGE_PRINT_FAMILIES.print.annotations,
    );
  });
});

describe('print pictures', () => {

  it('every picture, screen or print, has a path prefix no other picture starts with', () => {
    const prefixes = PAGE_PICTURES.flatMap((p) => [
      DOC_RESOURCES[p.resource].resolvePathPrefix('doc_1', 'L1'),
      DOC_RESOURCES[p.layerResource].resolvePathPrefix('doc_1', 'L1'),
    ]);
    expect(new Set(prefixes).size).toBe(prefixes.length);
    for (const a of prefixes) {
      for (const b of prefixes) {
        if (a !== b) expect(b.startsWith(a)).toBe(false);
      }
    }
  });

  it("a print picture needs its tier's rights and the rights to read what it draws, not doc.render", () => {
    for (const picture of PAGE_PICTURES.filter((p) => p.print !== null)) {
      const reads = PAGE_RENDER_FAMILIES[picture.family].needs.filter((s) => s !== 'doc.render');
      const needs = [...picture.print!.needs, ...reads];
      expect(picture.needs).not.toContain('doc.render');
      for (const id of [picture.resource, picture.layerResource]) {
        expect(checkResourceAccess(id, needs, NO_BITS)).toBe(true);
        for (const missing of needs) {
          const short = needs.filter((s) => s !== missing);
          expect(checkResourceAccess(id, short, NO_BITS)).toBe(false);
        }
      }
    }
  });
});
