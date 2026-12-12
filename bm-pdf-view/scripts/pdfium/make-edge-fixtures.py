#!/usr/bin/env python3
"""Edge-correctness fixtures for reduced-size JPEG decoding (non-MCU-aligned scans).

    python3 scripts/pdfium/make-edge-fixtures.py [out-dir]

out-dir defaults to pdfium/out/bm-fixtures (gitignored). Same requirements as
make-scan-fixtures.py, whose PDF writer and scan generator it reuses.
Check the output with scripts/pdfium/check-jpeg-edges.mjs.

Files (every image fills its page; sizes are typical scanner outputs, none a
multiple of the 16 px colour MCU in at least one direction):
  edge-border.pdf    scans with a 3 px black frame drawn on the outermost
                     pixels; the frame must survive at every zoom.
                       p1  A4 300 dpi colour  2480x3508 (height misaligned)
                       p2  Letter 300 dpi colour 2550x3300 (both misaligned)
                       p3  Letter 300 dpi grey   2550x3300
                       p4  A4 200 dpi colour  1654x2339
                       p5  A4 150 dpi grey    1240x1754
  edge-blackpad.pdf  the same five pages without the frame, but encoded the
                     way some encoders do it: the padding of the partial edge
                     blocks is black instead of a copy of the edge (encoded at
                     the padded size, then the SOF size patched down). The
                     page edge must stay paper-coloured (crbug.com/890745).
  edge-formats.pdf   the framed Letter 300 dpi colour page (2550x3300) in other
                     JPEG flavours: p1 progressive, p2 4:4:4, p3 4:2:2, p4
                     restart markers every MCU row, p5 Adobe CMYK (inverted,
                     /Decode [1 0 1 0 1 0 1 0]).
  edge-floor.pdf     what reduced decoding costs on its own: p1 is the
                     scan-jpeg-color page 1 image (2481x3507) cut to
                     2480x3504 (MCU-aligned, so even the stock runtime decodes
                     it at reduced size), drawn at the same pixel scale and
                     origin as p2, the full image. Rendered by the same runtime, p1 vs p2
                     over the shared area is the plain resampling difference.
"""
import importlib.util
import io
import os
import sys

from PIL import Image, ImageDraw

HERE = os.path.dirname(os.path.abspath(__file__))
spec = importlib.util.spec_from_file_location('scanfx', os.path.join(HERE, 'make-scan-fixtures.py'))
fx = importlib.util.module_from_spec(spec)
spec.loader.exec_module(fx)

OUT = sys.argv[1] if len(sys.argv) > 1 else os.path.join(HERE, '..', '..', 'pdfium', 'out', 'bm-fixtures')
A4 = (595.28, 841.89)
LETTER = (612.0, 792.0)
# (page size pt, image px, colour)
PAGES = [
    (A4, (2480, 3508), True),
    (LETTER, (2550, 3300), True),
    (LETTER, (2550, 3300), False),
    (A4, (1654, 2339), True),
    (A4, (1240, 1754), False),
]


def scan(i, size, color):
    img = fx.scan_image(100 + i, 300, color=True).resize(size)
    return img if color else img.convert('L')


def framed(img, t=3):
    img = img.copy()
    d = ImageDraw.Draw(img)
    w, h = img.size
    ink = 0 if img.mode == 'L' else (0, 0, 0)
    d.rectangle((0, 0, w - 1, t - 1), fill=ink)
    d.rectangle((0, h - t, w - 1, h - 1), fill=ink)
    d.rectangle((0, 0, t - 1, h - 1), fill=ink)
    d.rectangle((w - t, 0, w - 1, h - 1), fill=ink)
    return img


def black_padded_jpeg(img, q=80):
    """JPEG whose partial edge blocks are padded with black, not the edge."""
    w, h = img.size
    pw, ph = -(-w // 16) * 16, -(-h // 16) * 16
    padded = Image.new(img.mode, (pw, ph), 0)
    padded.paste(img, (0, 0))
    data = bytearray(fx.jpeg_bytes(padded, q))
    i = 2
    while i < len(data):
        assert data[i] == 0xFF
        marker = data[i + 1]
        seg = int.from_bytes(data[i + 2:i + 4], 'big')
        if marker in (0xC0, 0xC1, 0xC2):
            data[i + 5:i + 7] = h.to_bytes(2, 'big')
            data[i + 7:i + 9] = w.to_bytes(2, 'big')
            return bytes(data)
        i += 2 + seg
    raise RuntimeError('no SOF')


def add_jpeg_bytes(pdf, img, data):
    cs = '/DeviceRGB' if img.mode == 'RGB' else '/DeviceGray'
    return pdf.stream('/Type /XObject /Subtype /Image /Width %d /Height %d /ColorSpace %s '
                      '/BitsPerComponent 8 /Filter /DCTDecode' % (img.width, img.height, cs), data)


def make(path, kind):
    pdf = fx.Pdf()
    pages_num = pdf.reserve()
    pages = []
    for i, (pt, size, color) in enumerate(PAGES):
        img = scan(i, size, color)
        if kind == 'border':
            img = framed(img)
            xobj = add_jpeg_bytes(pdf, img, fx.jpeg_bytes(img))
        else:
            xobj = add_jpeg_bytes(pdf, img, black_padded_jpeg(img))
        pages.append(fx.image_page(pdf, pages_num, xobj, pt[0], pt[1]))
    pdf.write(path, pages, pages_num)


def make_formats(path):
    pdf = fx.Pdf()
    pages_num = pdf.reserve()
    img = framed(scan(1, (2550, 3300), True))
    pages = []
    for kw in (dict(progressive=True), dict(subsampling=0), dict(subsampling=1),
               dict(restart_marker_rows=1)):
        b = io.BytesIO()
        img.save(b, 'JPEG', quality=80, **kw)
        pages.append(fx.image_page(pdf, pages_num, add_jpeg_bytes(pdf, img, b.getvalue()), *LETTER))
    b = io.BytesIO()
    img.convert('CMYK').save(b, 'JPEG', quality=80)
    xobj = pdf.stream('/Type /XObject /Subtype /Image /Width %d /Height %d /ColorSpace /DeviceCMYK '
                      '/BitsPerComponent 8 /Decode [1 0 1 0 1 0 1 0] /Filter /DCTDecode'
                      % img.size, b.getvalue())
    pages.append(fx.image_page(pdf, pages_num, xobj, *LETTER))
    pdf.write(path, pages, pages_num)


def make_floor(path):
    pdf = fx.Pdf()
    pages_num = pdf.reserve()
    full = fx.scan_image(100, 300, True)  # same generator and seed as scan-jpeg-color p1
    fw, fh = full.size  # 2481x3507 (int(8.27 * 300) x int(11.69 * 300))
    cut = full.crop((0, 0, fw // 16 * 16, fh // 16 * 16))
    pages = []
    # p1: aligned image, top-aligned at the same pixel scale as p2.
    xobj = add_jpeg_bytes(pdf, cut, fx.jpeg_bytes(cut))
    w_pt = A4[0] * cut.width / fw
    h_pt = A4[1] * cut.height / fh
    content = pdf.stream('', b'q %.4f 0 0 %.4f 0 %.4f cm /Im0 Do Q' % (w_pt, h_pt, A4[1] - h_pt))
    pages.append(pdf.add('<< /Type /Page /Parent %d 0 R /MediaBox [0 0 %.2f %.2f] '
                         '/Resources << /XObject << /Im0 %d 0 R >> >> /Contents %d 0 R >>'
                         % (pages_num, A4[0], A4[1], xobj, content)))
    xobj = add_jpeg_bytes(pdf, full, fx.jpeg_bytes(full))
    pages.append(fx.image_page(pdf, pages_num, xobj, A4[0], A4[1]))
    pdf.write(path, pages, pages_num)


def main():
    os.makedirs(OUT, exist_ok=True)
    make(os.path.join(OUT, 'edge-border.pdf'), 'border')
    make(os.path.join(OUT, 'edge-blackpad.pdf'), 'blackpad')
    make_formats(os.path.join(OUT, 'edge-formats.pdf'))
    make_floor(os.path.join(OUT, 'edge-floor.pdf'))


if __name__ == '__main__':
    main()
