"""Read PDF pages and render their Markdown."""

import hashlib
from collections import Counter
from dataclasses import dataclass, field
from pathlib import Path
from typing import Callable, List, Optional, Set, Tuple
from urllib.parse import quote

TEXT_METHOD = '文字层'
OCR_METHOD = '本地 OCR，引用前请核对原页'
DECORATIVE_SHARE = 0.01
REPEATED_SHARE = 0.04
INVISIBLE_TEXT = 3
# ColorSpace, Mask and SMask are often stored as separate objects, so their numbers differ between equal copies.
APPEARANCE = ('BitsPerComponent', 'Decode', 'DecodeParms', 'Height', 'ImageMask', 'Width')


def _page_ranges(numbers: List[int]) -> str:
    ranges = []
    start = end = numbers[0]
    for number in numbers[1:]:
        if number == end + 1:
            end = number
        else:
            ranges.append((start, end))
            start = end = number
    ranges.append((start, end))
    return '、'.join(str(first) if first == last else f'{first}–{last}' for first, last in ranges)


@dataclass
class Figure:
    page: int
    ordinal: int
    box: Tuple[float, float, float, float]
    file: Optional[str] = None
    data: Optional[bytes] = None
    text: str = ''


@dataclass
class Note:
    page: int
    subtype: str
    title: str
    content: str


@dataclass
class Preview:
    page: int
    file: Optional[str] = None
    data: Optional[bytes] = None


@dataclass
class Review:
    page: int
    code: str
    message: str


@dataclass
class PdfPage:
    number: int
    body: str
    method: str
    figures: List[Figure] = field(default_factory=list)
    notes: List[Note] = field(default_factory=list)
    preview: Optional[Preview] = None
    reviews: List[Review] = field(default_factory=list)


@dataclass
class PdfDoc:
    pages: List[PdfPage]
    reviews: List[Review] = field(default_factory=list)


def _area(box) -> float:
    return (box[2] - box[0]) * (box[3] - box[1])


def _identities(document, placements) -> List[List[Optional[str]]]:
    cache, identities = {}, []
    for page, infos in zip(document, placements):
        largest = page.rect.width * page.rect.height * REPEATED_SHARE
        row = []
        for info in infos:
            xref = info['xref']
            if xref <= 0 or _area(info['bbox']) > largest:
                row.append(None)
                continue
            if xref not in cache:
                digest = hashlib.md5(document.xref_stream_raw(xref), usedforsecurity=False)
                digest.update(repr([document.xref_get_key(xref, key) for key in APPEARANCE]).encode())
                cache[xref] = digest.hexdigest()
            row.append(cache[xref])
        identities.append(row)
    return identities


def _repeated_identities(identities) -> Set[str]:
    pages = [{identity for identity in row if identity} for row in identities]
    return {identity for identity, count in Counter(identity for row in pages for identity in row).items() if count > 1}


def _figures(infos, identities, page, number: int, repeated) -> List[Figure]:
    limit = page.rect.width * page.rect.height
    content = [info for info, identity in zip(infos, identities)
               if _area(info['bbox']) > limit * (REPEATED_SHARE if identity in repeated else DECORATIVE_SHARE)]
    content.sort(key=lambda info: (info['bbox'][1], info['bbox'][0]))
    return [Figure(number, ordinal, tuple(float(value) for value in info['bbox'])) for ordinal, info in enumerate(content, 1)]


def _notes(page, number: int) -> Tuple[List[Note], bool]:
    notes, marked = [], False
    annotation = page.first_annot
    while annotation:
        subtype = annotation.type[1]
        if subtype not in {'Popup', 'Link'}:
            marked = True
            info = annotation.info
            if info.get('title') or info.get('content'):
                notes.append(Note(number, subtype, str(info.get('title') or ''), str(info.get('content') or '')))
        annotation = annotation.next
    return notes, marked


def _render_figure(page, figure, pymupdf) -> bytes:
    box = pymupdf.Rect(*figure.box) * page.rotation_matrix
    pixmap = page.get_pixmap(matrix=pymupdf.Matrix(2, 2), clip=box, annots=False, alpha=False)
    return pixmap.tobytes('png')


def _render_preview(page, pymupdf) -> bytes:
    pixmap = page.get_pixmap(matrix=pymupdf.Matrix(2, 2), annots=True, alpha=False)
    return pixmap.tobytes('png')


def _covers_page(figure, page) -> bool:
    return _area(figure.box) >= page.rect.width * page.rect.height * 0.9


def _invisible_characters(page) -> int:
    return sum(
        not chr(character[0]).isspace()
        for span in page.get_texttrace() if span['type'] == INVISIBLE_TEXT or not span['opacity']
        for character in span['chars']
    )


def _is_searchable_scan(figures, page) -> bool:
    return any(_covers_page(figure, page) for figure in figures) and _invisible_characters(page) >= 80


def read(blob: bytes, pictures: bool, ocr: Optional[Callable[[bytes], List[str]]]) -> PdfDoc:
    try:
        import pymupdf
    except ImportError as exc:
        raise ValueError('PDF 解析需要本地 PyMuPDF') from exc
    pages, unread, unrecognized = [], [], 0
    ocr_failed = False
    with pymupdf.open(stream=blob, filetype='pdf') as document:
        if document.needs_pass:
            raise ValueError('PDF 已加密，需提供可读取的授权副本')
        placements = [page.get_image_info(xrefs=True) for page in document]
        identities = _identities(document, placements)
        repeated = _repeated_identities(identities)
        for number, page in enumerate(document, 1):
            page_reviews = []
            figures = _figures(placements[number - 1], identities[number - 1], page, number, repeated)
            notes, marked = _notes(page, number)
            try:
                body = page.get_text(sort=True).strip()
                method = TEXT_METHOD
                if not body:
                    if ocr is None:
                        raise ValueError('未检出文字层，OCR 已关闭')
                    image = page.get_pixmap(matrix=pymupdf.Matrix(2, 2), alpha=False)
                    body = '\n'.join(ocr(image.tobytes('png'))).strip()
                    if not body:
                        raise ValueError('本地 OCR 未识别出文字')
                    method = OCR_METHOD
            except Exception as exc:
                page_reviews.append(Review(number, 'text-unread', f'第 {number} 页：{exc}'))
                method, body = '缺页', '正文未提取。'
            searchable_scan = method == TEXT_METHOD and _is_searchable_scan(figures, page)
            if not pictures and method == TEXT_METHOD and (notes or (figures and not searchable_scan)):
                unread.append(number)
            if pictures and searchable_scan:
                figures = [figure for figure in figures if not _covers_page(figure, page)]
            preview = None
            if pictures:
                for figure in figures:
                    figure.file = f'page-{number:03d}-figure-{figure.ordinal:03d}.png'
                    figure.data = _render_figure(page, figure, pymupdf)
                    if method == OCR_METHOD:
                        continue
                    if ocr_failed or ocr is None:
                        ocr_failed = True
                        unrecognized += 1
                        continue
                    try:
                        figure.text = '\n'.join(ocr(figure.data)).strip()
                    except Exception:
                        ocr_failed = True
                        unrecognized += 1
                if marked or (figures and not any(_covers_page(figure, page) for figure in figures)):
                    preview = Preview(number, f'page-{number:03d}-preview.png', _render_preview(page, pymupdf))
                if figures and method == TEXT_METHOD:
                    method += ' + 图片'
            pages.append(PdfPage(number, body, method, figures=figures, notes=notes, preview=preview, reviews=page_reviews))
    if not pages:
        raise ValueError('PDF 无页面')
    reviews = []
    if ocr_failed:
        reviews.append(Review(0, 'ocr-failed', f'本地 OCR 不可用，{unrecognized} 张图片未识别；请先配置 rapidocr-onnxruntime（ocr-failed）'))
    elif unread:
        reviews.append(Review(0, 'image-unread', f'第 {_page_ranges(unread)} 页含图片或批注，未读取；请加 --pdf-images 重跑（image-unread）'))
    return PdfDoc(pages, reviews)


def _link(folder, filename: str) -> str:
    return quote(f'{Path(folder).name}/{filename}')


def _figure_markdown(page, figure, folder, ocr_failed: bool) -> List[str]:
    parts = [f'![第 {page.number} 页 图 {figure.ordinal}]({_link(folder, figure.file)})']
    if figure.text:
        parts += ['图中文字（本地 OCR，引用前请核对原页）', figure.text]
    elif not ocr_failed and page.method != OCR_METHOD:
        parts.append('图中文字：未识别到文字')
    return parts


def _note_markdown(note: Note) -> str:
    title = f'，{note.title}' if note.title else ''
    lines = note.content.splitlines() or ['']
    lines[0] = f'批注（{note.subtype}{title}）　{lines[0]}'.rstrip()
    return '\n'.join('>' if not line else f'> {line}' for line in lines)


def markdown(doc: PdfDoc, folder=None) -> str:
    parts = []
    ocr_failed = any(review.code == 'ocr-failed' for review in doc.reviews)
    for page in doc.pages:
        parts += [f'## 第 {page.number} 页 · {page.method}', page.body]
        if folder is not None:
            for figure in page.figures:
                parts += _figure_markdown(page, figure, folder, ocr_failed)
            parts += [_note_markdown(note) for note in page.notes]
            if page.preview:
                parts.append(f'![第 {page.number} 页 整页预览]({_link(folder, page.preview.file)})')
    return '\n\n'.join(parts)


def reviews(doc: PdfDoc) -> List[Review]:
    return [review for page in doc.pages for review in page.reviews] + doc.reviews
