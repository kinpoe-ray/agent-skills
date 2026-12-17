"""Extract one explicitly supplied source to provenance-bearing UTF-8 Markdown."""
import argparse
import hashlib
import json
import os
import subprocess
import sys
from pathlib import Path
from urllib.parse import urlsplit

from office import LEGACY, READERS, read_office
from pdf import markdown as pdf_markdown, read as read_pdf, reviews as pdf_reviews
from setup_local import saved


def scrape(url):
    executable = os.environ.get('FIRECRAWL_LOCAL_BIN', 'firecrawl-local')
    env = {**os.environ, 'FIRECRAWL_CLOUD': 'off'}
    command = [executable, 'scrape', url, '--format', 'markdown']
    result = subprocess.run(command, env=env, capture_output=True, encoding='utf-8', errors='replace', timeout=90)
    if result.returncode:
        raise ValueError(result.stderr.strip() or 'firecrawl-local scrape failed')
    payload = json.loads(result.stdout)
    data = payload.get('data') or {}
    meta = data.get('metadata') or {}
    if (not payload.get('success') or data.get('blocked') or meta.get('statusCode', 200) >= 400
            or data.get('source') != 'local' or not (data.get('markdown') or '').strip()):
        raise ValueError(str(payload.get('error') or data.get('warning') or f'No verified local body (HTTP {meta.get("statusCode")})'))
    warning = data.get('warning') or meta.get('warning')
    return data['markdown'], [str(warning)] if warning else [], meta.get('engine', 'local'), None


def _ocr_callable():
    engine = None
    error = None

    def recognize(image):
        nonlocal engine, error
        if engine is None and error is None:
            try:
                from rapidocr_onnxruntime import RapidOCR
                engine = RapidOCR(intra_op_num_threads=2, inter_op_num_threads=1)
            except Exception as exc:
                error = f'本地 OCR 不可用，请检查 rapidocr-onnxruntime 和模型（{exc}）'
        if error:
            raise ValueError(error)
        lines, _ = engine(image)
        return [line[1] for line in lines or []]

    return recognize


def asset_folder(output):
    return output.with_name(f'{output.stem}.assets')


def extract(args):
    parts = urlsplit(args.source)
    if parts.scheme in ('http', 'https'):
        if args.pdf_images:
            raise ValueError('--pdf-images 只能用于本地 PDF')
        if not parts.hostname or parts.username or parts.password:
            raise ValueError('请提供不含登录凭据的已授权来源')
        body, notes, method, digest = scrape(args.source)
        return body, notes, method, digest, []
    path = Path(args.source)
    blob = path.read_bytes()
    suffix = path.suffix.lower()
    assets = []
    if suffix == '.pdf':
        folder = asset_folder(args.output) if args.pdf_images else None
        document = read_pdf(blob, pictures=args.pdf_images, ocr=_ocr_callable() if args.ocr else None)
        body, notes = pdf_markdown(document, folder), [review.message for review in pdf_reviews(document)]
        for page in document.pages:
            assets += [(figure.file, figure.data) for figure in page.figures if figure.file]
            if page.preview:
                assets.append((page.preview.file, page.preview.data))
    elif args.pdf_images:
        raise ValueError('--pdf-images 只能用于本地 PDF')
    elif suffix in READERS:
        body, notes = read_office(blob, suffix)
    elif suffix in LEGACY:
        raise ValueError(f'请将 {suffix} 在本地另存为 {LEGACY[suffix]} 后重试，并保留旧原件引用')
    elif suffix in ('.txt', '.md'):
        body, notes = blob.decode('utf-8-sig').strip(), []
    else:
        raise ValueError(f'尚未支持此本地格式 {suffix}；可提供 DOCX、XLSX、PPTX、PDF 或 UTF-8 文本')
    if not body:
        raise ValueError('来源正文为空')
    return body, notes, suffix[1:], hashlib.sha256(blob).hexdigest(), assets


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('source', help='One authorized http(s) URL or local file')
    parser.add_argument('--source-id', required=True, help='Stable key across revisions')
    parser.add_argument('--original', required=True, help='Reader-accessible reference for this exact revision')
    parser.add_argument('--output', type=Path, required=True)
    parser.add_argument('--ocr', action='store_true')
    parser.add_argument('--pdf-images', action='store_true')
    args = parser.parse_args()
    args.ocr = args.ocr or args.pdf_images
    try:
        profile = saved()
        tools = profile.get('inventory', {})
        if urlsplit(args.source).scheme in ('http', 'https'):
            for key, env_name in [('web', 'FIRECRAWL_LOCAL_BIN'), ('browser', 'FIRECRAWL_CHROME_PATH')]:
                item = tools.get(key, {})
                if item.get('可用') and Path(item['路径']).is_file():
                    os.environ.setdefault(env_name, item['路径'])
        else:
            backend = {'.docx': 'word', '.xlsx': 'excel', '.pptx': 'slides', '.pdf': 'ocr' if args.ocr else 'pdf'}.get(Path(args.source).suffix.lower())
            paths = profile.get('paths', {})
            python = paths.get(backend)
            if backend == 'ocr' and not python and not tools.get('ocr', {}).get('可用'):
                python = paths.get('pdf')
            if python and Path(python).is_file() and Path(python) != Path(sys.executable):
                return subprocess.run([python, __file__, *sys.argv[1:]]).returncode
        body, notes, method, digest, assets = extract(args)
        label = '原件 SHA-256' if digest else '抓取正文 SHA-256'
        digest = digest or hashlib.sha256(body.encode()).hexdigest()
        status = '正文不完整或有解析提示' if notes else '已提取'
        headers = [f'来源标识 `{args.source_id}`', f'原件 <{args.original}>', f'{label} `{digest}`', f'提取方式 {method} · {status}']
        if notes:
            headers.extend(f'- {note}' for note in notes)
        content = '\n\n'.join(headers + [body]) + '\n'
        folder = asset_folder(args.output) if args.pdf_images else None
        # Pictures are written before the Markdown, so both names must be free first.
        if folder is not None and (args.output.exists() or folder.exists()):
            raise ValueError('输出文件或同名 .assets 文件夹已存在，请换一个新的输出文件名')
        if assets:
            folder.mkdir()
            for filename, data in assets:
                (folder / filename).write_bytes(data)
        # A fresh output avoids mistaking an old success for the current run.
        with args.output.open('x', encoding='utf-8', newline='\n') as output:
            output.write(content)
        return 2 if notes else 0
    except (OSError, ValueError, RuntimeError, subprocess.SubprocessError) as exc:
        print(f'{args.source_id} ({args.source}): {exc}', file=sys.stderr)
        return 1


if __name__ == '__main__':
    sys.exit(main())
