"""Generate synthetic PDFs. Run once per revision into its own directory."""
import argparse
from pathlib import Path
import pymupdf as pdf


def typeset(page, lines):
    for index, line in enumerate(lines):
        runs = page.insert_text((48, 72 + index * 38), line, fontname='china-s', fontsize=17)
        if not runs:
            raise RuntimeError('Could not typeset the fixture')


def make_mixed_map(path):
    with pdf.open() as scratch:
        card = scratch.new_page(width=450, height=280)
        card.draw_rect(pdf.Rect(20, 20, 430, 260), color=(0.32, 0.48, 0.38), fill=(0.91, 0.94, 0.91), width=3)
        card.draw_rect(pdf.Rect(50, 70, 195, 215), color=(0.32, 0.48, 0.38), fill=(0.85, 0.90, 0.94), width=2)
        card.draw_rect(pdf.Rect(255, 60, 400, 225), color=(0.32, 0.48, 0.38), fill=(0.95, 0.89, 0.74), width=2)
        card.draw_line((195, 143), (255, 143), color=(0.32, 0.48, 0.38), width=5)
        for point, label in (((68, 150), '东侧入口'), ((273, 150), '展馆大厅')):
            if not card.insert_text(point, label, fontname='china-s', fontsize=24, color=(0.09, 0.15, 0.10)):
                raise RuntimeError('Could not typeset the fixture')
        raster = card.get_pixmap(matrix=pdf.Matrix(2, 2), alpha=False)

    with pdf.open() as document:
        page = document.new_page(width=612, height=792)
        if not page.insert_text((48, 70), '展馆地图', fontname='china-s', fontsize=24):
            raise RuntimeError('Could not typeset the fixture')
        page.insert_image(pdf.Rect(70, 130, 542, 423.6), pixmap=raster)
        page.draw_line((330, 390), (255, 335), color=(0.8, 0.1, 0.1), width=6)
        page.draw_polyline([(255, 335), (280, 338), (268, 358)], color=(0.8, 0.1, 0.1), width=6)
        annotation = page.add_text_annot((520, 120), '入口周一关闭')
        annotation.set_info(title='审核批注')
        annotation.update()
        document.save(path)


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
    make_mixed_map(args.directory / 'mixed-map.pdf')


if __name__ == '__main__':
    main()
