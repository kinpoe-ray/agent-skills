"""Create a standalone Markdown wiki or mirror the current user's Multica Docs tree."""
import argparse
import hashlib
import json
import os
import re
import subprocess
import tempfile
from datetime import date
from pathlib import Path
from urllib.parse import quote, urlsplit

TEMPLATES = {
    'A': ('个人综合库', ['关于我', '项目', '产品线', '主题']),
    'B': ('独立产品库', ['产品概览与版本', '功能与限制', '使用与维护', '服务与政策']),
    'C': ('团队产品组合库', ['团队目标', '产品线', '跨线协作', '共享规范']),
}
STATE = '.wiki-mirror.json'


def local(root, template):
    label, topics = TEMPLATES[template]
    marker = f'<!-- llm-wiki-maintainer: local {template} -->'
    rules = root / 'AGENTS.md'
    if rules.is_file() and marker in rules.read_text(encoding='utf-8').splitlines():
        if not all((root / p).is_file() for p in ('index.md', 'log.md')) or not all((root / p).is_dir() for p in ('Raw', 'Wiki')):
            raise ValueError('已有本地库的入口不完整，请先核对已存在的文件。')
        print('已识别同一模板，复用现有知识库。')
        return
    if root.exists() and any(root.iterdir()):
        raise ValueError('已有内容。请读取规则并预览合并方案，或指定专用空目录。')
    with tempfile.TemporaryDirectory(dir=root.parent) as temp:
        stage = Path(temp) / 'wiki'
        (stage / 'Raw' / '待整理').mkdir(parents=True)
        for topic in topics:
            (stage / 'Wiki' / topic).mkdir(parents=True)
        (stage / 'AGENTS.md').write_text(f'{marker}\n# {label}维护约定\n\n本目录为主库，一个根目录采用一个模板。用户提供的原件放入 Raw/，保留固定版本。综合结论写入 Wiki/ 并链接来源。每次入库复核 index.md、追加 log.md。查询先定位主题并回查原件，巡检记录缺口和矛盾。\n', encoding='utf-8')
        entries = '\n'.join(f'- [{topic}](Wiki/{quote(topic)}/)' for topic in topics)
        (stage / 'index.md').write_text(f'# {label}\n\n{entries}\n\n[资料收件](Raw/{quote("待整理")}/) · [维护约定](AGENTS.md) · [变更记录](log.md)\n', encoding='utf-8')
        (stage / 'log.md').write_text(f'# 变更记录\n\n## [{date.today()}] 初始化\n\n启用模板 {template} · {label}，主库位于本地。\n', encoding='utf-8')
        if root.exists():
            root.rmdir()  # Only succeeds for an empty directory.
        stage.rename(root)
    print(f'已建立本地{label}：{root}')


def safe(title):
    if not title or title.endswith((' ', '.')) or re.search(r'[<>:"/\\|?*\x00-\x1f]', title) or re.match(r'^(CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])(\.|$)', title, re.I):
        raise ValueError(f'本地无法原样保存名称：{title!r}')
    return title


def tree_state(root):
    files, dirs = {}, []
    for path in root.rglob('*'):
        key = path.relative_to(root).as_posix()
        if path.is_symlink() or getattr(path, 'is_junction', lambda: False)():
            raise ValueError(f'目录含外部链接：{key}')
        if path.is_dir():
            dirs.append(key)
        elif key != STATE:
            files[key] = hashlib.sha256(path.read_bytes()).hexdigest()
    return {'files': files, 'dirs': sorted(dirs)}


def mirror(root, workspace, url):
    def docs(*args):
        return json.loads(subprocess.check_output(['multica', '--workspace-id', workspace, 'doc', *args, '--output', 'json'], timeout=30))
    if urlsplit(url).scheme not in ('https', 'http') or not urlsplit(url).netloc:
        raise ValueError('--docs-url 需要工作区 Docs 的完整 URL')
    base = url.rstrip('/') + '/'
    identity = {'workspace': workspace, 'docs_url': base}
    def previous():
        if not root.exists() or not any(root.iterdir()):
            return None
        file = root / STATE
        if not file.is_file():
            raise ValueError('请选择专用空目录，或先核对已有副本的迁移方案。')
        state = json.loads(file.read_text(encoding='utf-8'))
        if state['source'] != identity or state['tree'] != tree_state(root):
            raise ValueError('来源或本地内容已改变，保留原副本。')
        return state
    old = previous()
    backup = root.with_name(root.name + '.wiki-previous')
    if backup.exists():
        raise ValueError(f'请先核对上次同步留下的备份：{backup}')
    listing = docs('list')
    folders = {f['id']: f for f in listing['folders']}
    def folder_path(fid):
        parts, visited = [], set()
        while fid:
            if fid in visited:
                raise ValueError('目录引用成环')
            visited.add(fid)
            f = folders[fid]
            parts.append(safe(f['title']))
            fid = f['parent_id']
        return Path(*reversed(parts))
    dirs = [folder_path(fid) for fid in folders]
    pages = {}
    for d in listing['docs']:
        name = safe(d['title'])
        pages[d['id']] = folder_path(d['folder_id']) / (name if name.lower().endswith('.md') else name + '.md')
    allpaths = [*dirs, *pages.values(), Path(STATE)]
    if len({p.as_posix().casefold() for p in allpaths}) != len(allpaths):
        raise ValueError('发现重名路径，请先核对 Docs 目录。')
    if old and set(old['revisions']) - set(pages):
        raise ValueError('旧页面消失或读取权限有变化，请先核对范围。')
    with tempfile.TemporaryDirectory(dir=root.parent) as temp:
        stage = Path(temp) / 'wiki'
        stage.mkdir()
        for path in dirs:
            (stage / path).mkdir(parents=True, exist_ok=True)
        revisions = {}
        for doc_id, path in pages.items():
            d = docs('get', doc_id)
            revisions[doc_id] = d['revision']
            def rewrite(m):
                target = pages.get(m[1])
                if target is None:
                    return m[0]
                return '](' + quote(Path(os.path.relpath(target, path.parent)).as_posix(), safe='/.-') + m[2] + ')'
            body = re.sub(r'\]\(' + re.escape(base) + r'([\w-]+)(#[^\s)]*|)\)', rewrite, d['content'])
            (stage / path).write_text(body, encoding='utf-8')
        latest = docs('list')
        snapshot = lambda data: (sorted((f['id'], f['parent_id'], f['title']) for f in data['folders']), sorted((d['id'], d['folder_id'], d['title'], d['revision']) for d in data['docs']))
        if snapshot(listing) != snapshot(latest) or revisions != {d['id']: d['revision'] for d in latest['docs']}:
            raise ValueError('导出期间 Docs 有变化，请重试。')
        state = {'source': identity, 'tree': tree_state(stage), 'revisions': revisions}
        if previous() != old:
            raise ValueError('同步期间本地副本被修改，请重新核对。')
        if state == old:
            print('Docs 与本地目录一致。')
            return
        (stage / STATE).write_text(json.dumps(state, ensure_ascii=False, indent=2), encoding='utf-8')
        if root.exists():
            root.rename(backup)
        try:
            stage.rename(root)
        except OSError:
            if backup.exists():
                backup.rename(root)
            raise
        if backup.exists():
            import shutil
            shutil.rmtree(backup)
    print(f'已镜像 {len(pages)} 页、{len(dirs)} 个目录：{root}')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest='command', required=True)
    init = commands.add_parser('local')
    init.add_argument('--root', required=True, type=Path)
    init.add_argument('--template', required=True, choices=TEMPLATES)
    sync = commands.add_parser('mirror')
    sync.add_argument('--root', required=True, type=Path)
    sync.add_argument('--workspace-id', required=True)
    sync.add_argument('--docs-url', required=True, help='例如 https://multica.ai/<工作区>/docs')
    args = parser.parse_args()
    root = args.root.expanduser().resolve()
    if root == root.parent:
        parser.error('请选择知识库专用目录')
    root.parent.mkdir(parents=True, exist_ok=True)
    lock = root.with_name('.' + root.name + '.wiki-lock')
    with lock.open('x'):
        pass
    try:
        if args.command == 'local':
            local(root, args.template)
        else:
            mirror(root, args.workspace_id, args.docs_url)
    finally:
        lock.unlink()


if __name__ == '__main__':
    main()
