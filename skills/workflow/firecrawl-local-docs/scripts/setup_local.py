"""Read-only capability inventory by default. Apply only an explicit user choice."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import platform
import shutil
import subprocess
import sys
import tempfile

from menu import DESTINATIONS, MODES, audience_dir, read_setting, render, signature, write_setting


def installing(argv, **kwargs):
    subprocess.run(argv, check=True, stdout=sys.stderr, **kwargs)


# Each check runs with the interpreter that will actually extract that format.
PACKAGES = {
    'word': ('python-docx>=1.2,<2', 'docx', 'from docx import Document; assert hasattr(Document(), "iter_inner_content")', '.docx'),
    'excel': ('openpyxl>=3.1,<4', 'openpyxl', 'from openpyxl import Workbook; assert Workbook().active is not None', '.xlsx'),
    'slides': ('python-pptx>=1,<2', 'pptx', 'from pptx import Presentation; assert len(Presentation().slides)==0', '.pptx'),
    'pdf': ('PyMuPDF', 'pymupdf', 'import pymupdf; d=pymupdf.open(); p=d.new_page(); p.insert_text((60,60), "OK"); assert "OK" in p.get_text()', '文字 PDF'),
    'ocr': ('rapidocr-onnxruntime', 'rapidocr_onnxruntime', 'import pymupdf; from rapidocr_onnxruntime import RapidOCR; RapidOCR(intra_op_num_threads=1, inter_op_num_threads=1)', '扫描 PDF'),
}
TOOLS = {'web': '网页和文档链接', 'browser': '动态网页渲染', 'node': 'MCP 的 Node.js 22+ 与 npx'}


def root():
    custom = os.environ.get('FIRECRAWL_DOCS_HOME')
    base = Path(custom) if custom else Path(os.environ.get('LOCALAPPDATA') or os.environ.get('XDG_CONFIG_HOME') or Path.home() / '.config') / 'firecrawl-local-docs'
    identity = f'{platform.node()}|{sys.executable}|{sys.version_info[:2]}'
    return base.absolute() / hashlib.sha256(identity.encode()).hexdigest()[:12]


def saved():
    try:
        return json.loads((root() / 'profile.json').read_text(encoding='utf-8'))
    except (FileNotFoundError, ValueError):
        return {}


def run(argv, timeout=45):
    return subprocess.run(list(map(str, argv)), capture_output=True, text=True, encoding='utf-8', errors='replace', timeout=timeout, check=True).stdout.strip()


def find_tool(key, paths):
    if key == 'web':
        return os.environ.get('FIRECRAWL_LOCAL_BIN') or paths.get(key) or shutil.which('firecrawl-local')
    if key == 'node':
        return paths.get(key) or shutil.which('node')
    names = ['chromium', 'google-chrome', 'chromium-browser', 'chrome', 'msedge']
    candidates = [os.environ.get('FIRECRAWL_CHROME_PATH'), paths.get(key), *(shutil.which(name) for name in names), '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome']
    for folder in ('PROGRAMFILES', 'PROGRAMFILES(X86)', 'LOCALAPPDATA'):
        if os.environ.get(folder):
            candidates.extend(str(Path(os.environ[folder]) / sub) for sub in ('Google/Chrome/Application/chrome.exe', 'Microsoft/Edge/Application/msedge.exe'))
    return next((path for path in candidates if path and Path(path).is_file()), None)


def inventory(paths):
    result = {}
    for key in [*PACKAGES, *TOOLS]:
        path = paths.get(key, sys.executable) if key in PACKAGES else find_tool(key, paths)
        label = PACKAGES[key][3] if key in PACKAGES else TOOLS[key]
        item = {'用途': label, '路径': str(Path(path).absolute()) if path else None, '可用': False}
        try:
            if not path:
                raise ValueError('未找到本地可执行文件')
            if key in PACKAGES:
                package, _, probe, _ = PACKAGES[key]
                dist = package.split('>')[0]
                version = run([path, '-B', '-c', f'{probe}; import importlib.metadata as m; print(m.version({dist!r}))'])
            elif key == 'browser' and os.name == 'nt':
                # chrome --version on Windows may open a window. Read its file metadata instead.
                env = dict(os.environ, FCD_BROWSER_FILE=str(path))
                version = subprocess.check_output(['powershell.exe', '-NoProfile', '-Command', '(Get-Item -LiteralPath $env:FCD_BROWSER_FILE).VersionInfo.ProductVersion'], env=env, text=True, timeout=10).strip()
                if not version:
                    raise ValueError('未能读取浏览器版本')
            else:
                version = run([path, '--version'])
                if key == 'node':
                    if int(version.lstrip('v').split('.')[0]) < 22:
                        raise ValueError(f'{version}，MCP 需要 Node.js 22+')
                    npx = shutil.which('npx', path=str(Path(path).parent))
                    if not npx:
                        raise ValueError('缺少同一 Node 环境的 npx')
                    version += ' / npx ' + run([npx, '--version'])
            item.update({'可用': True, '版本': version.splitlines()[-1]})
        except (OSError, ValueError, IndexError, subprocess.SubprocessError) as exc:
            detail = getattr(exc, 'stderr', '') or str(exc)
            item['原因'] = detail.strip().splitlines()[-1]
        result[key] = item
    return result


def bin_dir(env):
    return env / ('Scripts' if os.name == 'nt' else 'bin')


def install(key):
    # Use a new directory so a failed retry cannot damage a working backend.
    root().mkdir(parents=True, exist_ok=True)
    target = Path(tempfile.mkdtemp(prefix=key+'-', dir=root()))
    try:
        if key == 'web':
            installing(['cargo', 'install', '--locked', '--root', str(target), 'firecrawl-local'])
            return str(target / 'bin' / ('firecrawl-local.exe' if os.name == 'nt' else 'firecrawl-local'))
        installing([sys.executable, '-m', 'venv', str(target)])
        python = bin_dir(target) / ('python.exe' if os.name == 'nt' else 'python')
        specs = [PACKAGES[key][0]] if key in PACKAGES else ['playwright' if key == 'browser' else 'nodejs-wheel>=22,<26']
        if key == 'ocr':
            specs.append(PACKAGES['pdf'][0])
        installing([python, '-m', 'pip', 'install', *specs])
        if key == 'browser':
            env = dict(os.environ, PLAYWRIGHT_BROWSERS_PATH=str(target / 'browsers'))
            installing([python, '-m', 'playwright', 'install', 'chromium'], env=env)
            code = 'from playwright.sync_api import sync_playwright; p=sync_playwright().start(); print(p.chromium.executable_path); p.stop()'
            return subprocess.check_output([python, '-c', code], env=env, text=True).strip()
        if key == 'node':
            code = 'import nodejs_wheel, pathlib; print(next(path for path in pathlib.Path(nodejs_wheel.__file__).parent.rglob("node.exe" if __import__("os").name=="nt" else "node") if path.is_file()))'
            return run([python, '-c', code])
        return str(python)
    except (OSError, subprocess.SubprocessError):
        shutil.rmtree(target, ignore_errors=True)
        raise


def verify_selected(key, item):
    """Exercise configured capabilities using only local synthetic input."""
    path = item['路径']
    if key in ('word', 'excel', 'slides'):
        make = {
            'word': 'from docx import Document; d=Document(); d.add_paragraph("LOCAL-OK"); d.save(b)',
            'excel': 'from openpyxl import Workbook; d=Workbook(); d.active["B2"]="LOCAL-OK"; d.save(b)',
            'slides': 'from pptx import Presentation; d=Presentation(); s=d.slides.add_slide(d.slide_layouts[0]); s.shapes.title.text="LOCAL-OK"; d.save(b)',
        }[key]
        suffix = PACKAGES[key][3]
        helper = str(Path(__file__).resolve().parent)
        code = f'import sys,io; sys.path.insert(0,{helper!r}); from office import read_office; b=io.BytesIO(); {make}; body,_=read_office(b.getvalue(),{suffix!r}); assert "LOCAL-OK" in body'
        run([path, '-B', '-c', code])
    elif key == 'ocr':
        code = 'import pymupdf as p; from rapidocr_onnxruntime import RapidOCR; d=p.open(); page=d.new_page(width=400,height=100); page.insert_text((20,60),"LOCAL TEST",fontsize=38); img=page.get_pixmap().tobytes("png"); lines,_=RapidOCR(intra_op_num_threads=2, inter_op_num_threads=1)(img); assert "LOCAL" in " ".join(x[1] for x in lines or []).upper()'
        run([path, '-B', '-c', code], timeout=90)
    elif key == 'node':
        assert run([path, '-e', 'console.log("LOCAL-OK")']) == 'LOCAL-OK'
    elif key == 'browser':
        with tempfile.TemporaryDirectory() as directory:
            page = Path(directory) / 'probe.html'
            page.write_text('<body><script>document.body.textContent=["LOCAL","OK"].join("-")</script></body>', encoding='utf-8')
            dom = run([path, '--headless', '--disable-gpu', '--disable-extensions', '--no-first-run', f'--user-data-dir={directory}/profile', '--dump-dom', page.as_uri()])
            if 'LOCAL-OK' not in dom:
                raise ValueError('浏览器未返回本地脚本渲染后的文字')
    elif key == 'web':
        from http.server import BaseHTTPRequestHandler, HTTPServer
        from threading import Thread

        class Handler(BaseHTTPRequestHandler):
            def do_GET(self):
                self.send_response(200)
                self.send_header('Content-Type', 'text/html; charset=utf-8')
                self.end_headers()
                self.wfile.write(b'<main>LOCAL-OK</main>')

        with HTTPServer(('127.0.0.1', 0), Handler) as server:
            thread = Thread(target=server.serve_forever, daemon=True)
            thread.start()
            try:
                data = subprocess.check_output([path, 'scrape', f'http://127.0.0.1:{server.server_port}/', '--browser', 'never'], env=dict(os.environ, FIRECRAWL_CLOUD='off'), timeout=60)
                result = json.loads(data)['data']
                if result.get('source') != 'local' or 'LOCAL-OK' not in result.get('markdown', ''):
                    raise ValueError('本地抓取样例未通过')
            finally:
                server.shutdown()
                thread.join()
    # The PDF inventory probe already writes and extracts a local page.


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--choice', choices=['reuse', 'enable', 'skip'], help='Apply only after the user chose this option')
    parser.add_argument('--add', nargs='+', choices=[*PACKAGES, *TOOLS], default=[])
    parser.add_argument('--use', action='append', default=[], metavar='KEY=PATH', help='Probe an existing interpreter or executable instead of installing')
    parser.add_argument('--menu', action='store_true', help='Print the complete business menu, even after setup')
    parser.add_argument('--audience', help='Workspace and requesting member, not the runtime owner')
    parser.add_argument('--ack-menu', action='store_true', help='Remember that this user has been shown this inventory')
    parser.add_argument('--destination', choices=DESTINATIONS, help='Change only the requested default delivery method')
    parser.add_argument('--select', nargs='+', choices=MODES, default=[], help='Prefer these modes; never installs packages')
    parser.add_argument('--unselect', nargs='+', choices=MODES, default=[], help='Skip these modes by default; never uninstalls packages')
    parser.add_argument('--docs-create', choices=['unknown', 'verified', 'denied'], default='unknown')
    parser.add_argument('--docs-update', choices=['unknown', 'verified', 'denied'], default='unknown')
    parser.add_argument('--dynamic-verified', action='store_true', help='This environment passed a dynamic scrape')
    parser.add_argument('--mcp-verified', action='store_true', help='This environment passed MCP initialize and list-tools')
    args = parser.parse_args()
    changing_preference = args.destination or args.select or args.unselect
    if set(args.select) & set(args.unselect):
        parser.error('cannot select and unselect the same mode')
    if (args.ack_menu or changing_preference) and not args.audience:
        parser.error('remembering a menu or delivery preference requires --audience')
    if args.menu and (args.choice or changing_preference or args.ack_menu):
        parser.error('--menu is read-only; apply confirmed changes separately')
    if (args.choice == 'enable') != bool(args.add):
        parser.error('use --choice enable with --add CAPABILITY ...')
    profile = saved()
    paths = dict(profile.get('paths', {}))
    for override in args.use:
        key, sep, value = override.partition('=')
        if not sep or key not in {*PACKAGES, *TOOLS} or not Path(value).is_file():
            parser.error('--use requires a known capability and an existing file')
        paths[key] = str(Path(value).resolve())
    detected = inventory(paths)
    request = not profile or detected != profile.get('inventory')
    missing = [key for key, item in detected.items() if not item['可用']]
    report = {'执行环境': f'{platform.system()} / Python {platform.python_version()} / {sys.executable}', '本机配置目录': str(root()), '工具': detected,
              '内置格式': ['UTF-8 .txt', '.md'], '旧格式转换': {'.doc': '.docx', '.xls': '.xlsx', '.ppt': '.pptx'}, '缺失': missing}
    if not args.choice:
        report['状态'] = '需要选择' if request else '复用已保存选择'
        if request:
            installers = {key: spec[0] for key, spec in PACKAGES.items()}
            installers.update(ocr='PyMuPDF + rapidocr-onnxruntime（含本地模型）', web='cargo install --locked firecrawl-local（需已有 Rust/C 工具链）', browser='Playwright + Chromium', node='nodejs-wheel（含 Node/npm/npx）')
            report['可选安装'] = {key: installers[key] for key in missing}
            report['选择'] = '复用现有能力 / 补齐指定能力 / 跳过本次补齐。无人值守时回传此请求，现有格式可以继续。'
        else:
            report['已保存选择'] = profile['choice']
    else:
        for key in args.add:
            if not detected[key]['可用']:
                paths[key] = install(key)
        if args.add:
            detected = inventory(paths)
            for key in args.add:
                if not detected[key]['可用']:
                    raise ValueError(f'配置后检查失败：{key}，{detected[key]}')
                verify_selected(key, detected[key])
        requested = list(dict.fromkeys([*profile.get('requested', []), *args.add]))
        profile.update(choice=args.choice, requested=requested, paths=paths, inventory=detected)
        write_setting(root(), 'profile.json', profile)
        report.update({'状态': '已保存并复测' if args.add else '已保存选择', '工具': detected, '缺失': [k for k,v in detected.items() if not v['可用']]})
    directory = audience_dir(root(), args.audience) if args.audience else None
    if args.destination:
        write_setting(directory, 'destination.json', args.destination)
    destination = read_setting(directory, 'destination.json', 'task')
    for key in args.select + args.unselect:
        write_setting(directory, key + '.json', key in args.select)
    modes = {}
    for key in MODES:
        enabled = read_setting(directory, key + '.json', None)
        if enabled is not None:
            modes[key] = enabled
    report['处理偏好'] = modes
    stamp = signature(detected)
    if args.ack_menu:
        write_setting(directory, 'shown.json', stamp)
    report['自动展示菜单'] = read_setting(directory, 'shown.json', None) != stamp
    report['默认交付'] = destination
    report['菜单'] = render(detected, destination, modes, args.docs_create, args.docs_update, args.dynamic_verified, args.mcp_verified)
    print(report['菜单'] if args.menu else json.dumps(report, ensure_ascii=False, indent=2))


if __name__ == '__main__':
    try:
        main()
    except (OSError, ValueError, subprocess.SubprocessError) as error:
        sys.exit(f'配置未完成，原选择仍可用：{error}')
