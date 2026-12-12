#!/usr/bin/env python3
"""Generate large "scanned medical record" test PDFs for scripts/pdfium/bench.mjs.

    python3 scripts/pdfium/make-scan-fixtures.py [out-dir]

out-dir defaults to pdfium/out/bm-fixtures (gitignored). Needs Pillow (with
OpenJPEG + libtiff, as the stock wheels have), numpy, and the `jbig2` encoder
(jbig2enc: `apt-get install jbig2`) for the JBIG2 files.

Files (A4 pages; images fill the page like a scanner's output):
  scan-jpeg-color.pdf   12 pages, 300 dpi colour JPEG (2480x3508, q80)
  scan-jpeg-gray.pdf    12 pages, 300 dpi grey JPEG
  scan-jpx.pdf           6 pages, 200 dpi colour JPEG 2000 (lossy, 5 levels)
  scan-ccitt.pdf        12 pages, 300 dpi 1-bit CCITT G4
  scan-jbig2.pdf        12 pages, 300 dpi 1-bit JBIG2 generic region (arithmetic)
  scan-jbig2-sym.pdf    12 pages, 300 dpi 1-bit JBIG2 symbol mode + shared globals
  records-1500.pdf    1500 pages: every 5th a typed text report page, the rest
                         150 dpi grey JPEG scans drawn from a pool of 40 images
                         (each page its own page object and content stream)
Content is synthetic (random words), deterministic (fixed seed).
"""
import io
import os
import random
import subprocess
import sys
import tempfile
import zlib

import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.abspath(os.path.join(HERE, '..', '..'))
OUT = os.path.abspath(sys.argv[1]) if len(sys.argv) > 1 else os.path.join(REPO, 'pdfium', 'out', 'bm-fixtures')
A4 = (595.28, 841.89)
FONT = '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf'
FONT_B = '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf'
WORDS = ('patient blood pressure diagnosis history medication dose daily mg ml left right '
         'chest abdomen normal abnormal follow-up clinic report radiology finding impression '
         'cardiac renal hepatic examination laboratory result glucose sodium potassium '
         'discharge admission physician signature date ward bed allergy none known').split()


# ---------------------------------------------------------------------------
# minimal PDF writer
# ---------------------------------------------------------------------------
class Pdf:
    def __init__(self):
        self.objs = []  # bytes or None (reserved)

    def reserve(self):
        self.objs.append(None)
        return len(self.objs)

    def set(self, num, body):
        self.objs[num - 1] = body if isinstance(body, bytes) else body.encode('latin-1')

    def add(self, body):
        n = self.reserve()
        self.set(n, body)
        return n

    def stream(self, dict_entries, data):
        return self.add(b'<< ' + dict_entries.encode('latin-1') + b' /Length %d >>\nstream\n' % len(data)
                        + data + b'\nendstream')

    def write(self, path, page_nums, pages_num):
        kids = ' '.join('%d 0 R' % p for p in page_nums)
        self.set(pages_num, '<< /Type /Pages /Kids [%s] /Count %d >>' % (kids, len(page_nums)))
        catalog = self.add('<< /Type /Catalog /Pages %d 0 R >>' % pages_num)
        out = io.BytesIO()
        out.write(b'%PDF-1.7\n%\xe2\xe3\xcf\xd3\n')
        offsets = []
        for i, body in enumerate(self.objs):
            offsets.append(out.tell())
            out.write(b'%d 0 obj\n' % (i + 1) + body + b'\nendobj\n')
        xref = out.tell()
        out.write(b'xref\n0 %d\n0000000000 65535 f \n' % (len(self.objs) + 1))
        for o in offsets:
            out.write(b'%010d 00000 n \n' % o)
        out.write(b'trailer\n<< /Size %d /Root %d 0 R >>\nstartxref\n%d\n%%%%EOF\n'
                  % (len(self.objs) + 1, catalog, xref))
        with open(path, 'wb') as f:
            f.write(out.getvalue())
        print('%-24s %4d pages %8.1f MB' % (os.path.basename(path), len(page_nums), out.tell() / 1e6))


def image_page(pdf, pages_num, xobj, w_pt=A4[0], h_pt=A4[1]):
    content = pdf.stream('', b'q %.2f 0 0 %.2f 0 0 cm /Im0 Do Q' % (w_pt, h_pt))
    return pdf.add('<< /Type /Page /Parent %d 0 R /MediaBox [0 0 %.2f %.2f] '
                   '/Resources << /XObject << /Im0 %d 0 R >> >> /Contents %d 0 R >>'
                   % (pages_num, w_pt, h_pt, xobj, content))


# ---------------------------------------------------------------------------
# synthetic scans
# ---------------------------------------------------------------------------
def scan_image(seed, dpi, color=True):
    rnd = random.Random(seed)
    w, h = int(8.27 * dpi), int(11.69 * dpi)
    paper = (246, 243, 236) if color else (240, 240, 240)
    img = Image.new('RGB', (w, h), paper)
    d = ImageDraw.Draw(img)
    s = dpi / 300
    f = ImageFont.truetype(FONT, int(30 * s))
    fb = ImageFont.truetype(FONT_B, int(44 * s))
    m = int(180 * s)
    d.text((m, m), 'GENERAL HOSPITAL  -  MEDICAL RECORD  #%06d' % rnd.randrange(10 ** 6), font=fb,
           fill=(20, 30, 90))
    d.line((m, m + 70 * s, w - m, m + 70 * s), fill=(40, 40, 40), width=max(1, int(4 * s)))
    y = m + 120 * s
    while y < h - m:
        if rnd.random() < 0.06 and y < h - m - 600 * s:
            # a form box / table, or a photo-like region (wound / x-ray print)
            bw, bh = int(rnd.uniform(0.4, 0.8) * (w - 2 * m)), int(rnd.uniform(250, 550) * s)
            if rnd.random() < 0.5:
                g = np.random.default_rng(seed * 7 + int(y)).normal(128, 50, (bh // 8, bw // 8, 3))
                patch = Image.fromarray(np.clip(g, 0, 255).astype('uint8')).resize((bw, bh), Image.BICUBIC)
                img.paste(patch.filter(ImageFilter.GaussianBlur(3 * s)), (m, int(y)))
            else:
                d.rectangle((m, y, m + bw, y + bh), outline=(30, 30, 30), width=max(1, int(3 * s)))
                for r in range(1, 5):
                    d.line((m, y + r * bh / 5, m + bw, y + r * bh / 5), fill=(60, 60, 60), width=max(1, int(2 * s)))
            y += bh + 40 * s
            continue
        line = ' '.join(rnd.choice(WORDS) for _ in range(rnd.randint(6, 14)))
        ink = (rnd.randint(0, 40), rnd.randint(0, 40), rnd.randint(40, 90)) if rnd.random() < 0.2 else (25, 25, 25)
        d.text((m + rnd.randint(0, 8), y), line, font=f, fill=ink)
        y += 48 * s
    img = img.rotate(rnd.uniform(-0.6, 0.6), resample=Image.BILINEAR, fillcolor=paper)
    # scanner noise + slight blur
    arr = np.asarray(img).astype(np.int16)
    arr += np.random.default_rng(seed).normal(0, 6, arr.shape).astype(np.int16)
    img = Image.fromarray(np.clip(arr, 0, 255).astype('uint8')).filter(ImageFilter.GaussianBlur(0.6 * s))
    return img if color else img.convert('L')


def jpeg_bytes(img, q=80):
    b = io.BytesIO()
    img.save(b, 'JPEG', quality=q, optimize=False)
    return b.getvalue()


def add_jpeg(pdf, img, q=80):
    cs = '/DeviceRGB' if img.mode == 'RGB' else '/DeviceGray'
    return pdf.stream('/Type /XObject /Subtype /Image /Width %d /Height %d /ColorSpace %s '
                      '/BitsPerComponent 8 /Filter /DCTDecode' % (img.width, img.height, cs), jpeg_bytes(img, q))


def bilevel(img):
    return img.convert('L').point(lambda v: 255 if v > 150 else 0, '1')


def g4_bytes(bw):
    """Raw CCITT G4 data of a 1-bit image (single TIFF strip)."""
    b = io.BytesIO()
    bw.save(b, 'TIFF', compression='group4')
    t = Image.open(io.BytesIO(b.getvalue()))
    offs, counts = t.tag_v2[273], t.tag_v2[279]
    raw = b.getvalue()
    return b''.join(raw[o:o + c] for o, c in zip(offs, counts))


def make_jpeg(path, n, color):
    pdf = Pdf()
    pages = pdf.reserve()
    kids = [image_page(pdf, pages, add_jpeg(pdf, scan_image(100 + i, 300, color))) for i in range(n)]
    pdf.write(path, kids, pages)


def make_jpx(path, n):
    pdf = Pdf()
    pages = pdf.reserve()
    kids = []
    for i in range(n):
        img = scan_image(200 + i, 200, True)
        b = io.BytesIO()
        img.save(b, 'JPEG2000', quality_mode='rates', quality_layers=[40], num_resolutions=5, irreversible=True)
        x = pdf.stream('/Type /XObject /Subtype /Image /Width %d /Height %d /ColorSpace /DeviceRGB '
                       '/BitsPerComponent 8 /Filter /JPXDecode' % (img.width, img.height), b.getvalue())
        kids.append(image_page(pdf, pages, x))
    pdf.write(path, kids, pages)


def make_ccitt(path, n):
    pdf = Pdf()
    pages = pdf.reserve()
    kids = []
    for i in range(n):
        bw = bilevel(scan_image(300 + i, 300, False))
        x = pdf.stream('/Type /XObject /Subtype /Image /Width %d /Height %d /ColorSpace /DeviceGray '
                       '/BitsPerComponent 1 /Filter /CCITTFaxDecode /DecodeParms << /K -1 /Columns %d '
                       '/Rows %d /BlackIs1 false >>' % (bw.width, bw.height, bw.width, bw.height), g4_bytes(bw))
        kids.append(image_page(pdf, pages, x))
    pdf.write(path, kids, pages)


def make_jbig2(path, n, symbol):
    with tempfile.TemporaryDirectory() as tmp:
        files = []
        for i in range(n):
            p = os.path.join(tmp, 'p%03d.png' % i)
            bilevel(scan_image(400 + i, 300, False)).save(p)
            files.append(p)
        base = os.path.join(tmp, 'out')
        if symbol:
            subprocess.run(['jbig2', '-s', '-p', '-b', base] + files, check=True, cwd=tmp,
                           stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
            glob = open(base + '.sym', 'rb').read()
            segs = [open('%s.%04d' % (base, i), 'rb').read() for i in range(n)]
        else:
            glob = None
            segs = []
            for f in files:
                r = subprocess.run(['jbig2', '-p', f], check=True, capture_output=True)
                segs.append(r.stdout)
        pdf = Pdf()
        pages = pdf.reserve()
        gnum = pdf.stream('', glob) if glob else None
        kids = []
        for i, data in enumerate(segs):
            w, h = Image.open(files[i]).size
            parms = ' /DecodeParms << /JBIG2Globals %d 0 R >>' % gnum if gnum else ''
            x = pdf.stream('/Type /XObject /Subtype /Image /Width %d /Height %d /ColorSpace /DeviceGray '
                           '/BitsPerComponent 1 /Filter /JBIG2Decode%s' % (w, h, parms), data)
            kids.append(image_page(pdf, pages, x))
        pdf.write(path, kids, pages)


def text_report_content(rnd):
    ops = ['BT /F1 16 Tf 56 790 Td (DISCHARGE SUMMARY - PATIENT %06d) Tj ET' % rnd.randrange(10 ** 6),
           'BT /F2 10 Tf 13 TL 56 760 Td']
    for _ in range(52):
        ops.append('(%s) \'' % ' '.join(rnd.choice(WORDS) for _ in range(rnd.randint(8, 13))))
    ops.append('ET 0.5 w 56 770 m 540 770 l S')
    return zlib.compress('\n'.join(ops).encode('latin-1'))


def make_records(path, n, pool=40):
    pdf = Pdf()
    pages = pdf.reserve()
    f1 = pdf.add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>')
    f2 = pdf.add('<< /Type /Font /Subtype /Type1 /BaseFont /Times-Roman /Encoding /WinAnsiEncoding >>')
    imgs = [add_jpeg(pdf, scan_image(1000 + i, 150, False), 75) for i in range(pool)]
    rnd = random.Random(7)
    kids = []
    for i in range(n):
        if i % 5 == 4:
            c = pdf.stream('/Filter /FlateDecode', text_report_content(rnd))
            kids.append(pdf.add('<< /Type /Page /Parent %d 0 R /MediaBox [0 0 595.28 841.89] '
                                '/Resources << /Font << /F1 %d 0 R /F2 %d 0 R >> >> /Contents %d 0 R >>'
                                % (pages, f1, f2, c)))
        else:
            kids.append(image_page(pdf, pages, imgs[rnd.randrange(pool)]))
    pdf.write(path, kids, pages)


def main():
    os.makedirs(OUT, exist_ok=True)
    jobs = [
        ('scan-jpeg-color.pdf', lambda p: make_jpeg(p, 12, True)),
        ('scan-jpeg-gray.pdf', lambda p: make_jpeg(p, 12, False)),
        ('scan-jpx.pdf', lambda p: make_jpx(p, 6)),
        ('scan-ccitt.pdf', lambda p: make_ccitt(p, 12)),
        ('scan-jbig2.pdf', lambda p: make_jbig2(p, 12, False)),
        ('scan-jbig2-sym.pdf', lambda p: make_jbig2(p, 12, True)),
        ('records-1500.pdf', lambda p: make_records(p, 1500)),
    ]
    only = os.environ.get('ONLY')
    for name, fn in jobs:
        if only and only not in name:
            continue
        fn(os.path.join(OUT, name))


if __name__ == '__main__':
    main()
