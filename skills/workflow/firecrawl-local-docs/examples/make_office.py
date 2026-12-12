"""Rebuild synthetic Office fixtures with python-docx, openpyxl and python-pptx."""
from pathlib import Path

from docx import Document
from openpyxl import Workbook
from pptx import Presentation


def main():
    directory = Path(__file__).parent / 'fixtures'
    directory.mkdir(exist_ok=True)
    doc = Document()
    doc.add_heading('青栎杯盖补寄（模拟）', 0)
    doc.add_paragraph('办理补寄时请附杯底批次号照片。')
    table = doc.add_table(rows=2, cols=2)
    for row, values in zip(table.rows, [('部件', '补寄代号'), ('杯盖', 'QL-CAP-42')]):
        for cell, value in zip(row.cells, values):
            cell.text = value
    doc.save(directory / 'cap.docx')

    workbook = Workbook()
    sheet = workbook.active
    sheet.title = '运费补贴'
    sheet.append(['区域', '补贴上限（元）'])
    sheet.append(['青栎北区', 13])
    workbook.save(directory / 'freight.xlsx')

    deck = Presentation()
    for title, detail in [('青栎保温袋售后（模拟）', '客户服务培训'), ('保温袋色差复核', '请在自然光下拍摄两张对比照片。')]:
        slide = deck.slides.add_slide(deck.slide_layouts[1])
        slide.shapes.title.text = title
        slide.placeholders[1].text = detail
    deck.save(directory / 'colour.pptx')


if __name__ == '__main__':
    main()
