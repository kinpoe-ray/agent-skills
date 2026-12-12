"""Read business text with source-local coordinates. Never run Office or macros."""
from io import BytesIO
from zipfile import BadZipFile, ZipFile


def word(blob):
    from docx import Document
    from docx.text.paragraph import Paragraph

    doc = Document(BytesIO(blob))
    lines = []
    paragraphs = tables = 0
    for block in doc.iter_inner_content():
        if isinstance(block, Paragraph):
            paragraphs += 1
            if block.text.strip():
                lines.append(f'段落 {paragraphs}　{block.text}')
        else:
            tables += 1
            for row, cells in enumerate(block.rows, 1):
                for column, cell in enumerate(cells.cells, 1):
                    if cell.text.strip():
                        lines.append(f'表 {tables} · 第 {row} 行第 {column} 列　{cell.text}')
    notes = []
    if doc.element.xpath('.//w:txbxContent | .//w:tbl/w:tr/w:tc/w:tbl | .//w:sdt | .//w:ins | .//w:del'):
        notes.append('含文本框、嵌套表、内容控件或修订标记，请核对原件。')
    return lines, notes


def excel(blob):
    from openpyxl import load_workbook

    book = load_workbook(BytesIO(blob), read_only=True, data_only=False, keep_links=False)
    lines, notes = [], []
    try:
        for sheet in book.worksheets:
            # Misreported worksheet dimensions are common in third-party exports.
            sheet.reset_dimensions()
            for row in sheet.iter_rows():
                for cell in row:
                    if cell.value is None:
                        continue
                    value = cell.value
                    if cell.data_type == 'f':
                        value = f'公式 {getattr(value, "text", value)}'
                        if not notes:
                            notes.append('包含公式，仅记录公式表达式，数值请核对工作簿。')
                    lines.append(f'工作表「{sheet.title}」· {cell.coordinate}　{value}')
    finally:
        book.close()
    return lines, notes


def powerpoint(blob):
    from pptx import Presentation
    from pptx.enum.shapes import MSO_SHAPE_TYPE

    lines, notes = [], []

    def visit(shapes, location):
        for index, shape in enumerate(shapes, 1):
            where = f'{location} · 对象 {index}'
            if shape.shape_type == MSO_SHAPE_TYPE.GROUP:
                visit(shape.shapes, where)
            elif shape.has_table:
                for row, cells in enumerate(shape.table.rows, 1):
                    for col, cell in enumerate(cells.cells, 1):
                        if cell.text.strip():
                            lines.append(f'{where} · 第 {row} 行第 {col} 列　{cell.text}')
            elif shape.has_text_frame:
                for number, paragraph in enumerate(shape.text_frame.paragraphs, 1):
                    if paragraph.text.strip():
                        lines.append(f'{where} · 段落 {number}　{paragraph.text}')
            else:
                notes.append(f'{where} 为非文字对象，请核对原幻灯片。')

    for number, slide in enumerate(Presentation(BytesIO(blob)).slides, 1):
        visit(slide.shapes, f'幻灯片 {number}')
    return lines, notes


READERS = {'.docx': word, '.xlsx': excel, '.pptx': powerpoint}
LEGACY = {'.doc': '.docx', '.xls': '.xlsx', '.ppt': '.pptx'}


def read_office(blob, suffix):
    try:
        with ZipFile(BytesIO(blob)) as package:
            files = package.namelist()
            has_extra = any(any(tag in name for tag in ('/media/', '/charts/', '/diagrams/', '/embeddings/', 'word/header', 'word/footer', 'word/footnotes', 'word/endnotes', '/notesSlides/notesSlide')) for name in files)
        lines, notes = READERS[suffix](blob)
    except ImportError as exc:
        raise ValueError(f'{suffix} 解析器不可用，请运行 setup_local.py 检测并选择配置：{exc}') from exc
    except (BadZipFile, KeyError, ValueError, OSError) as exc:
        raise ValueError(f'{suffix} 无法读取，请检查加密、格式或文件损坏：{exc}') from exc
    if has_extra:
        notes.append('原件含图片、图表、备注或其他附属内容，仅提取正文文字，请对照原件。')
    if not lines:
        raise ValueError(f'{suffix} 未检出可定位的正文文字')
    return '\n\n'.join(lines), notes
