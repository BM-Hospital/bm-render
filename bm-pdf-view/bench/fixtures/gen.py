#!/usr/bin/env python3
"""
Generate large stress-test PDFs for the bm-pdf-view benchmarks.

Output goes to bench/out/fixtures (gitignored). Nothing here is committed
except this script. Requires Pillow, numpy and reportlab (all pip-installable).

  python3 bench/fixtures/gen.py            # default set
  python3 bench/fixtures/gen.py --scan-pages 2000

Fixtures:
  scans-<N>.pdf   N pages of full-page scanned-style JPEG images (A4; grayscale
                  200 dpi with every 8th page a 150 dpi colour scan), like a
                  scanned medical record. Each page has its OWN image XObject
                  (the JPEG bytes are drawn from a pool of distinct scans), so
                  the renderer decodes every page - no cross-page image reuse.
  report-<N>.pdf  N pages of text/vector-heavy report (paragraphs, tables, line
                  charts with many segments), built with reportlab.
  mixed.pdf       120 pages mixing sizes: A0 vector drawings, A3 colour scans,
                  Letter text pages.
"""
import argparse
import io
import math
import os
import random
import sys
import zlib

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, '..', 'out', 'fixtures')


# --------------------------------------------------------------------------- scans
def fake_scan(width, height, color, seed, quality):
    rng = random.Random(seed)
    nrng = np.random.default_rng(seed)
    bg = 238 + rng.randint(0, 10)
    img = Image.new('L', (width, height), bg)
    d = ImageDraw.Draw(img)
    margin = width // 12
    y = margin
    line_h = max(10, height // 110)
    # header block, "letterhead"
    d.rectangle([margin, y, margin + width // 3, y + line_h * 3], fill=40)
    y += line_h * 6
    while y < height - margin:
        if rng.random() < 0.08:  # paragraph gap / table
            if rng.random() < 0.4:
                rows = rng.randint(3, 8)
                for r in range(rows + 1):
                    d.line([margin, y + r * line_h * 2, width - margin, y + r * line_h * 2], fill=60, width=2)
                for c in range(5):
                    x = margin + c * (width - 2 * margin) // 4
                    d.line([x, y, x, y + rows * line_h * 2], fill=60, width=2)
                y += rows * line_h * 2 + line_h * 2
            else:
                y += line_h * 2
            continue
        x = margin + (rng.randint(0, 3) * line_h if rng.random() < 0.1 else 0)
        end = width - margin - (rng.randint(0, width // 3) if rng.random() < 0.15 else 0)
        while x < end:
            w = rng.randint(line_h, line_h * 6)
            ink = rng.randint(20, 80)
            d.rectangle([x, y + line_h // 5, min(x + w, end), y + line_h], fill=ink)
            x += w + line_h // 2
        y += int(line_h * 1.7)
    # handwriting-ish scribble / stamp
    for _ in range(rng.randint(1, 3)):
        cx, cy = rng.randint(margin, width - margin), rng.randint(margin, height - margin)
        pts = [(cx + i * 6, cy + int(20 * math.sin(i / 3.0 + seed))) for i in range(rng.randint(20, 60))]
        d.line(pts, fill=30, width=3)
    img = img.rotate(rng.uniform(-0.8, 0.8), resample=Image.BILINEAR, fillcolor=bg)
    img = img.filter(ImageFilter.GaussianBlur(0.6))
    arr = np.asarray(img, dtype=np.int16)
    arr = arr + nrng.normal(0, 2.5, arr.shape).astype(np.int16)
    arr = np.clip(arr, 0, 255).astype(np.uint8)
    img = Image.fromarray(arr, 'L')
    if color:
        tint = Image.merge('RGB', (img.point(lambda v: min(255, v + 6)), img, img.point(lambda v: max(0, v - 10))))
        # a colour photo / form header region
        ph = Image.fromarray(nrng.integers(0, 255, (height // 5, width // 3, 3), dtype=np.uint8), 'RGB').filter(ImageFilter.GaussianBlur(8))
        tint.paste(ph, (width - margin - width // 3, margin))
        img = tint
    buf = io.BytesIO()
    img.save(buf, 'JPEG', quality=quality, optimize=False)
    return buf.getvalue(), img.size, ('DeviceRGB' if color else 'DeviceGray')


class PdfWriter:
    """A tiny streaming PDF writer: objects are written as produced."""

    def __init__(self, path):
        self.f = open(path, 'wb')
        self.offsets = {}
        self.f.write(b'%PDF-1.7\n%\xe2\xe3\xcf\xd3\n')
        self.next_id = 3  # 1 = catalog, 2 = pages

    def alloc(self):
        n = self.next_id
        self.next_id += 1
        return n

    def obj(self, num, body, stream=None):
        self.offsets[num] = self.f.tell()
        self.f.write(b'%d 0 obj\n' % num)
        if stream is not None:
            self.f.write(body + b'/Length %d>>\nstream\n' % len(stream))
            self.f.write(stream)
            self.f.write(b'\nendstream\n')
        else:
            self.f.write(body + b'\n')
        self.f.write(b'endobj\n')

    def finish(self, page_ids):
        kids = b' '.join(b'%d 0 R' % p for p in page_ids)
        self.obj(2, b'<</Type/Pages/Count %d/Kids[%s]>>' % (len(page_ids), kids))
        self.obj(1, b'<</Type/Catalog/Pages 2 0 R>>')
        xref = self.f.tell()
        size = self.next_id
        self.f.write(b'xref\n0 %d\n0000000000 65535 f \n' % size)
        for i in range(1, size):
            self.f.write(b'%010d 00000 n \n' % self.offsets.get(i, 0))
        self.f.write(b'trailer\n<</Size %d/Root 1 0 R>>\nstartxref\n%d\n%%%%EOF\n' % (size, xref))
        self.f.close()


def add_image_page(w, jpeg, size, cs, page_w, page_h, label):
    img_id, content_id, font_id, page_id = w.alloc(), w.alloc(), w.alloc(), w.alloc()
    w.obj(img_id, b'<</Type/XObject/Subtype/Image/Width %d/Height %d/ColorSpace/%s/BitsPerComponent 8/Filter/DCTDecode'
          % (size[0], size[1], cs.encode()), jpeg)
    # a tiny invisible-ish text label so search/text extraction has something per page
    content = (b'q %.2f 0 0 %.2f 0 0 cm /Im0 Do Q BT /F1 7 Tf 20 12 Td (%s) Tj ET'
               % (page_w, page_h, label.encode()))
    w.obj(content_id, b'<</Filter/FlateDecode', zlib.compress(content))
    w.obj(font_id, b'<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>')
    w.obj(page_id, b'<</Type/Page/Parent 2 0 R/MediaBox[0 0 %.2f %.2f]/Resources<</XObject<</Im0 %d 0 R>>/Font<</F1 %d 0 R>>>>/Contents %d 0 R>>'
          % (page_w, page_h, img_id, font_id, content_id))
    return page_id


def gen_scans(path, pages, pool=24):
    print(f'scans: building {pool} distinct scans ...', flush=True)
    A4 = (595.28, 841.89)
    gray = [fake_scan(1654, 2339, False, 1000 + i, 60) for i in range(pool)]
    color = [fake_scan(1240, 1754, True, 2000 + i, 75) for i in range(max(2, pool // 4))]
    w = PdfWriter(path)
    ids = []
    for i in range(pages):
        jpeg, size, cs = color[(i // 8) % len(color)] if i % 8 == 7 else gray[i % len(gray)]
        ids.append(add_image_page(w, jpeg, size, cs, A4[0], A4[1], f'Scanned record page {i + 1} MRN-{100000 + i}'))
        if (i + 1) % 250 == 0:
            print(f'  {i + 1}/{pages}', flush=True)
    w.finish(ids)


# --------------------------------------------------------------------------- report
LOREM = ('Patient presented with intermittent chest pain radiating to the left arm. ECG showed sinus rhythm '
         'with occasional premature ventricular contractions. Troponin levels were within normal limits on '
         'serial measurement. Echocardiography demonstrated preserved ejection fraction with mild left '
         'ventricular hypertrophy. Recommend continued beta blocker therapy, lipid panel follow-up and '
         'outpatient stress testing. Blood pressure was elevated at admission and responded to treatment. ').split()


def gen_report(path, pages):
    from reportlab.lib import colors
    from reportlab.lib.pagesizes import A4
    from reportlab.pdfgen import canvas

    rng = random.Random(7)
    c = canvas.Canvas(path, pagesize=A4, pageCompression=1)
    W, H = A4
    for p in range(pages):
        c.setFont('Helvetica-Bold', 14)
        c.drawString(50, H - 50, f'Clinical laboratory report - section {p // 10 + 1}, page {p + 1}')
        c.setFont('Helvetica', 8.5)
        y = H - 75
        kind = p % 4
        if kind in (0, 2):
            # dense paragraphs
            while y > 60:
                words = [rng.choice(LOREM) for _ in range(rng.randint(14, 19))]
                c.drawString(50, y, ' '.join(words))
                y -= 10.5
        if kind == 1:
            # table
            c.setFont('Helvetica', 7.5)
            for r in range(70):
                yy = H - 80 - r * 10.5
                if r % 2 == 0:
                    c.setFillColor(colors.Color(0.93, 0.95, 1))
                    c.rect(48, yy - 2.5, W - 96, 10.5, stroke=0, fill=1)
                    c.setFillColor(colors.black)
                for col in range(7):
                    c.drawString(52 + col * 70, yy, f'{rng.random() * 200:7.2f} mg/dL' if col else f'Analyte {r + 1}')
                c.setLineWidth(0.25)
                c.line(48, yy - 2.5, W - 48, yy - 2.5)
        if kind == 3:
            # vector charts: four line charts with many segments + scatter
            for k in range(4):
                ox, oy, cw, ch = 60 + (k % 2) * 250, H - 120 - (k // 2) * 330 - 260, 220, 250
                c.setLineWidth(0.4)
                c.setStrokeColor(colors.grey)
                for gx in range(11):
                    c.line(ox + gx * cw / 10, oy, ox + gx * cw / 10, oy + ch)
                for gy in range(11):
                    c.line(ox, oy + gy * ch / 10, ox + cw, oy + gy * ch / 10)
                for s, col in enumerate((colors.red, colors.blue, colors.green)):
                    c.setStrokeColor(col)
                    c.setLineWidth(0.8)
                    path_ = c.beginPath()
                    v = ch / 2
                    path_.moveTo(ox, oy + v)
                    for i in range(1, 400):
                        v = min(ch, max(0, v + rng.uniform(-6, 6)))
                        path_.lineTo(ox + i * cw / 400, oy + v)
                    c.drawPath(path_, stroke=1, fill=0)
                c.setFillColor(colors.Color(0.2, 0.2, 0.6, alpha=0.5))
                for i in range(150):
                    c.circle(ox + rng.random() * cw, oy + rng.random() * ch, 1.5, stroke=0, fill=1)
                c.setFillColor(colors.black)
            c.setStrokeColor(colors.black)
        c.setFont('Helvetica', 7)
        c.drawString(W / 2 - 20, 25, f'- {p + 1} -')
        c.showPage()
    c.save()


# --------------------------------------------------------------------------- mixed
def gen_mixed(path, pages=120):
    from reportlab.lib import colors
    from reportlab.lib.pagesizes import A0, A3, letter
    from reportlab.lib.utils import ImageReader
    from reportlab.pdfgen import canvas

    rng = random.Random(11)
    c = canvas.Canvas(path, pageCompression=1)
    scans = [fake_scan(2480, 3508, True, 3000 + i, 72) for i in range(4)]
    for p in range(pages):
        kind = p % 3
        if kind == 0:
            W, H = A0
            c.setPageSize(A0)
            c.setLineWidth(0.3)
            for i in range(6000):  # dense CAD-like drawing
                x, y = rng.random() * W, rng.random() * H
                c.line(x, y, x + rng.uniform(-80, 80), y + rng.uniform(-80, 80))
            c.setFont('Helvetica', 30)
            c.drawString(80, 80, f'Floor plan sheet {p + 1}')
        elif kind == 1:
            W, H = A3
            c.setPageSize(A3)
            jpeg, size, _ = scans[p % len(scans)]
            # distinct image objects per page (reportlab dedupes identical bytes, so tweak the comment)
            img = Image.open(io.BytesIO(jpeg))
            buf = io.BytesIO()
            img.save(buf, 'JPEG', quality=72, comment=f'page{p}'.encode())
            c.drawImage(ImageReader(io.BytesIO(buf.getvalue())), 0, 0, W, H)
        else:
            W, H = letter
            c.setPageSize(letter)
            c.setFont('Times-Roman', 10)
            y = H - 60
            while y > 50:
                c.drawString(54, y, ' '.join(rng.choice(LOREM) for _ in range(16)))
                y -= 12
        c.showPage()
    c.save()


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--scan-pages', type=int, default=1000)
    ap.add_argument('--report-pages', type=int, default=500)
    ap.add_argument('--mixed-pages', type=int, default=120)
    ap.add_argument('--only', choices=['scans', 'report', 'mixed'])
    a = ap.parse_args()
    os.makedirs(OUT, exist_ok=True)
    jobs = {
        'scans': (f'scans-{a.scan_pages}.pdf', lambda p: gen_scans(p, a.scan_pages)),
        'report': (f'report-{a.report_pages}.pdf', lambda p: gen_report(p, a.report_pages)),
        'mixed': ('mixed.pdf', lambda p: gen_mixed(p, a.mixed_pages)),
    }
    for name, (fname, fn) in jobs.items():
        if a.only and a.only != name:
            continue
        path = os.path.join(OUT, fname)
        if os.path.exists(path):
            print(f'{fname}: exists, skipping')
            continue
        tmp = path + '.tmp'
        fn(tmp)
        os.replace(tmp, path)
        print(f'{fname}: {os.path.getsize(path) / 1e6:.1f} MB')


if __name__ == '__main__':
    sys.exit(main())
