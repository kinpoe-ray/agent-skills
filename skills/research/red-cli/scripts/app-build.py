"""Package an existing offline H5 directory without running its contents."""
import hashlib
import json
import os
from pathlib import Path
import re
import stat
import sys
import tempfile
import unicodedata
import zipfile

MAX_ZIP = 10 * 1024 * 1024
MAX_TOTAL = 30 * 1024 * 1024
TYPES = {'.html', '.css', '.js', '.json', '.png', '.jpg', '.jpeg', '.gif', '.webp', '.svg', '.woff', '.woff2'}
EXCLUDED = {'node_modules', '__macosx', 'src', 'source', 'test', 'tests', 'package.json',
            'package-lock.json', 'npm-shrinkwrap.json', 'composer.json', 'deno.json',
            'angular.json', 'turbo.json', 'nx.json', 'lerna.json', 'gulpfile.js', 'gruntfile.js'}
CONFIG = re.compile(r'^(?:[jt]sconfig|vite|webpack|rollup|esbuild|babel|postcss|tailwind)(?:\.|$)|\.config\.')
CREDENTIAL = re.compile(r'(?:^|[._-])(?:credentials?|secrets?|(?:access[._-]?)?tokens?|passwords?|'
                        r'cookies?|sessions?|auth|env|private[._-]?key|api[._-]?key|service[._-]?account(?:key)?)(?:[._-]|$)')
SENSITIVE = re.compile(rb'-----BEGIN [A-Z ]*PRIVATE KEY-----|sourceMappingURL\s*=|'
                       rb'\b(?:(?:api|private|access)[_-]?key|(?:(?:access|refresh)[_-]?)?token|'
                       rb'''(?:(?:client|api|app)[_-]?)?secret|password|authorization|cookie)["']?\s*[:=]\s*["'][^"']''', re.I)


class BuildError(Exception):
    pass


def name_key(name):
    key = unicodedata.normalize('NFKC', name).casefold()
    if (not key.isprintable() or key != key.strip() or key.endswith('.')
            or re.search(r'[\\/:<>"|?*]', key)
            or re.fullmatch(r'con|prn|aux|nul|conin\$|conout\$|(?:com|lpt)\d', key.split('.')[0].rstrip())):
        raise BuildError('路径含歧义或保留名称')
    return key


def local_path(raw):
    path = Path(raw)
    if (not path.is_absolute() or not path.name or raw.startswith(('//', '\\\\'))
            or raw.replace(os.altsep or os.sep, os.sep) != str(path)):
        raise BuildError('请使用规范的本地绝对路径')
    if os.name == 'nt':
        import ctypes
        if not re.fullmatch('[a-zA-Z]:', path.drive) or ctypes.windll.kernel32.GetDriveTypeW(path.anchor) == 4:
            raise BuildError('只支持本地磁盘')
    for part in path.parts[1:]:
        name_key(part)
    return path


def inspect(path):
    info = path.lstat()
    if stat.S_ISLNK(info.st_mode) or getattr(info, 'st_file_attributes', 0) & stat.FILE_ATTRIBUTE_REPARSE_POINT:
        raise BuildError('路径中不允许链接或重解析点')
    return info


def check_directory(directory, excluded=None):
    for path in (*reversed(directory.parents), directory):
        info = inspect(path)
        if not stat.S_ISDIR(info.st_mode):
            raise BuildError('目录无效')
        if excluded and os.path.samestat(info, excluded):
            raise BuildError('输出必须位于输入目录之外')
    return info


def check_entry(key, info):
    if (key.startswith('.') or getattr(info, 'st_file_attributes', 0) & stat.FILE_ATTRIBUTE_HIDDEN
            or key in EXCLUDED or CONFIG.search(key) or CREDENTIAL.search(key)):
        raise BuildError('请移除源码、隐藏文件、凭据或构建配置')


def assets(directory):
    seen = set()
    for path in sorted(directory.iterdir()):
        key = name_key(path.name)
        if key in seen or '%' in key or '#' in key:
            raise BuildError('静态资源路径重复或有歧义')
        seen.add(key)
        info = inspect(path)
        check_entry(key, info)
        if stat.S_ISDIR(info.st_mode):
            yield from assets(path)
        elif stat.S_ISREG(info.st_mode) and info.st_nlink == 1 and path.suffix.lower() in TYPES:
            yield path, info
        else:
            raise BuildError('包含链接、特殊文件或不支持的文件类型')


def read_asset(path, info, remaining):
    if info.st_size > remaining:
        raise BuildError('解压总量超过 30 MiB')
    flags = os.O_RDONLY | getattr(os, 'O_NOFOLLOW', 0) | getattr(os, 'O_NONBLOCK', 0) | getattr(os, 'O_BINARY', 0)
    with os.fdopen(os.open(path, flags), 'rb') as stream:
        current = os.fstat(stream.fileno())
        if not os.path.samestat(info, current) or current.st_nlink != 1:
            raise BuildError('打包期间文件发生变化')
        data = stream.read(info.st_size + 1)
    if len(data) != info.st_size:
        raise BuildError('打包期间文件发生变化')
    if path.suffix.lower() in {'.html', '.js', '.css', '.json', '.svg'} and SENSITIVE.search(data):
        raise BuildError('请移除凭据或源码映射')
    return data


def write_zip(root, stream):
    total = 0
    with zipfile.ZipFile(stream, 'w', allowZip64=False) as archive:
        for path, entry in assets(root):
            name = path.relative_to(root).as_posix()
            data = read_asset(path, entry, MAX_TOTAL - total)
            if path.suffix.lower() == '.html' and (name != 'index.html' or not data.decode('utf-8-sig').strip()):
                raise BuildError('仅允许根目录有一个非空的 index.html')
            total += len(data)
            archive.writestr(zipfile.ZipInfo(name), data, compress_type=zipfile.ZIP_DEFLATED)
        if 'index.html' not in archive.namelist():
            raise BuildError('根目录缺少 index.html')
    if stream.tell() > MAX_ZIP:
        raise BuildError('压缩包超过 10 MiB')
    stream.seek(0)
    blob = stream.read()
    return dict(status='built', files=len(archive.infolist()), bytes=len(blob), sha256=hashlib.sha256(blob).hexdigest())


def build(root, output):
    info = check_directory(root)
    check_entry(name_key(root.name), info)
    check_directory(output.parent, excluded=info)
    if output.suffix.lower() != '.zip' or os.path.lexists(output):
        raise BuildError('请选择尚不存在的 ZIP 文件')

    temp = tempfile.NamedTemporaryFile(dir=output.parent, delete=False)
    try:
        with temp:
            result = write_zip(root, temp)
        # Only Windows rename fails if another build just created the target.
        if os.name == 'nt':
            os.rename(temp.name, output)
        else:
            os.link(temp.name, output)
        return result
    finally:
        Path(temp.name).unlink(missing_ok=True)


if __name__ == '__main__':
    try:
        if len(sys.argv) != 3:
            raise BuildError('需要静态产物目录和输出 ZIP 路径')
        print(json.dumps(build(local_path(sys.argv[1]), local_path(sys.argv[2]))))
    except Exception as exc:
        error = str(exc) if isinstance(exc, BuildError) else '打包失败，请检查本地路径和文件权限'
        sys.stderr.buffer.write((error + '\n').encode('utf-8'))
        sys.exit(1)
