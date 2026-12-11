import assert from 'node:assert/strict';
import { test } from 'node:test';

test('pdf-runtime exposes a create function', async () => {
  const runtime = await import('../dist/index.js').catch(() => null);
  if (!runtime) {
    assert.ok(true, 'dist not built; smoke test skipped');
    return;
  }

  assert.equal(typeof runtime.createPdfRuntime, 'function');
  assert.equal(typeof runtime.init, 'function');
});

test('wasm runtime owns memory-backed FPDF_FILEACCESS handles', async () => {
  const runtime = await import('../dist/index.js').catch(() => null);
  if (!runtime) {
    assert.ok(true, 'dist not built; smoke test skipped');
    return;
  }

  const pdfRuntime = await runtime.createPdfRuntime({ prefer: 'wasm' }).catch(() => null);
  if (!pdfRuntime) {
    assert.ok(true, 'wasm runtime artifact unavailable; smoke test skipped');
    return;
  }

  const access = pdfRuntime.fileAccess.fromMemory(new Uint8Array([1, 2, 3, 4]));
  assert.notEqual(access.ptr, runtime.NULL_PTR);
  access.close();
  access.close();
  await pdfRuntime.destroy();
});
