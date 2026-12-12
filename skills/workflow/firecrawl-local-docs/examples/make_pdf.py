"""Generate synthetic PDFs. Run once per revision into its own directory."""
import argparse
from pathlib import Path
import pymupdf as pdf


def typeset(page, lines):
    for index, line in enumerate(lines):
        runs = page.insert_text((48, 72 + index * 38), line, fontname='china-s', fontsize=17)
        if not runs:
            raise RuntimeError('Could not typeset the fixture')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('days', type=int, choices=[17, 21])
    parser.add_argument('directory', type=Path)
    args = parser.parse_args()
    args.directory.mkdir(parents=True, exist_ok=True)
    with pdf.open() as doc:
        lines = ['青栎随行杯售后条款（模拟）', f'签收后 {args.days} 天内可申请换货。']
        typeset(doc.new_page(), lines)
        doc.save(args.directory / 'exchange.pdf')
    with pdf.open() as source, pdf.open() as mixed:
        typeset(mixed.new_page(), ['青栎扫描验收样本', '本页保留文字层。'])
        page = source.new_page()
        typeset(page, ['凭订单编号办理售后'])
        raster = page.get_pixmap(matrix=pdf.Matrix(2, 2))
        scan = mixed.new_page()
        scan.insert_image(scan.rect, pixmap=raster)
        mixed.save(args.directory / 'scan.pdf', deflate=True)


if __name__ == '__main__':
    main()
