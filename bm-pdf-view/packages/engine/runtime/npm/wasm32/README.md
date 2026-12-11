# @bm-pdf-view/engine-runtime-wasm32

The engine's PDF runtime as WebAssembly, for browsers and Node.

The files in `lib/` are prebuilt: taken unchanged from the upstream
`@embedpdf/engine-runtime-wasm32@3.6.0` package (EmbedPDF, Apache-2.0).
`lib/wasm-inline.js` is generated from `lib/embedpdf.wasm` at build time by
`../../build/generate-wasm-inline.mjs`.

## Entries

- `.` — the Emscripten module factory (Node or browser glue by export condition).
- `./embedpdf.wasm` — the binary.
- `./wasm-url` — the binary's URL, resolved by the consumer's bundler.
- `./wasm-inline` — the binary gzipped and base64-encoded.

## License

Apache-2.0

Derived from PDFium; not affiliated with or endorsed by Google.
