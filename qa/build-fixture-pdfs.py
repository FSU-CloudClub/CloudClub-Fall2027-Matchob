from pathlib import Path
from reportlab.pdfgen import canvas
from reportlab.lib.pagesizes import letter
from reportlab.lib.utils import simpleSplit

root = Path(__file__).resolve().parents[1]
for name in ('casey', 'morgan'):
    source = root / 'qa' / 'expanded-fixtures' / f'{name}.txt'
    dest = source.with_suffix('.pdf')
    pdf = canvas.Canvas(str(dest), pagesize=letter)
    pdf.setTitle(f'{name.title()} fictional QA resume')
    y = 742
    for i, line in enumerate(source.read_text(encoding='utf-8').splitlines()):
        heading = line.isupper() and len(line) < 40
        font = 'Helvetica-Bold' if heading or i == 0 else 'Helvetica'
        size = 17 if i == 0 else 11
        pdf.setFont(font, size)
        for wrapped in simpleSplit(line, font, size, 480) or ['']:
            pdf.drawString(66, y, wrapped)
            y -= 24 if i == 0 else 16
    pdf.save()
    print(dest)
