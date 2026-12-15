"""Fingerprint one Creator Skill ZIP in memory. Never extract or execute its files."""
import hashlib
import io
import json
import re
import stat
import sys
import unicodedata
import zipfile

LIMIT = 16 * 1024 * 1024


def read_zip(raw):
    if not raw.startswith(b'PK\x03\x04') or len(raw) > LIMIT:
        raise ValueError
    files, paths = {}, {}
    total = 0
    root = None
    with zipfile.ZipFile(io.BytesIO(raw)) as archive:
        if len(archive.infolist()) > 2000:
            raise ValueError
        for entry in archive.infolist():
            total += entry.file_size
            mode = stat.S_IFMT(entry.external_attr >> 16)
            if (total > LIMIT or entry.file_size > LIMIT // 2 or entry.flag_bits & 1
                    or entry.compress_type not in (zipfile.ZIP_STORED, zipfile.ZIP_DEFLATED)
                    or mode not in (0, stat.S_IFDIR if entry.is_dir() else stat.S_IFREG)):
                raise ValueError
            name = entry.orig_filename
            if name != entry.filename or len(name) > 512 or re.search(r'[\\:<>"|?*\x00-\x1f\x7f]', name):
                raise ValueError
            parts = (name[:-1] if entry.is_dir() else name).split('/')
            if len(parts) > 32 or any(not p or p.endswith(('.', ' ')) or len(p) > 255 for p in parts):
                raise ValueError
            key = unicodedata.normalize('NFC', '/'.join(parts)).casefold()
            if key in paths:
                raise ValueError
            paths[key] = entry.is_dir()
            if entry.is_dir():
                if entry.file_size:
                    raise ValueError
                continue
            if '__MACOSX' in parts or parts[-1] == '.DS_Store' or parts[-1].startswith('._'):
                continue
            root = root or parts[0]
            if len(parts) < 2 or parts[0] != root:
                raise ValueError
            relative = '/'.join(parts[1:])
            if relative != 'SKILL.md' and parts[-1].casefold() == 'skill.md':
                raise ValueError
            files[relative] = archive.read(entry)
            if len(files[relative]) != entry.file_size:
                raise ValueError
    for key in paths:
        while '/' in key:
            key = key.rsplit('/', 1)[0]
            if paths.get(key) is False:  # A file cannot also be a parent directory.
                raise ValueError
    return files


def inspect(raw):
    files = read_zip(raw)
    guide = files['SKILL.md'].decode('utf-8-sig').replace('\r\n', '\n')
    match = re.match(r'---[ \t]*\n(.*?)^---[ \t]*(?:\n|$)', guide, re.S | re.M)
    if not match:
        raise ValueError
    header, body = match[1], guide[match.end():]
    names = re.findall(r'^name:[ \t]*(.*)$', header, re.M)
    identity = re.fullmatch(r'''(["']?)([a-z0-9-]{1,64})\1''', names[0].strip()) if len(names) == 1 else None
    if not identity:
        raise ValueError
    name = identity[2]
    versions = re.findall(r'''^[ \t]*version:[ \t]*(["']?)([0-9A-Za-z.+-]{1,64})\1[ \t]*$''', header, re.M)
    version = versions[0][1] if len(versions) == 1 else None
    package = json.loads(files.get('skill-package.json', '{}'))
    if package.get('name', name) != name or (version and package.get('version', version) != version):
        raise ValueError
    version = package.get('version', version)
    if version is not None and not re.fullmatch(r'[0-9][0-9A-Za-z.+-]{0,63}', version):
        version = None
    environment = None
    if name == 'redskillhub-upload':
        titles = re.findall(r'^# +redskillhub-upload *[（(](Prod|Beta)[）)] *$', body, re.M)
        gates = re.findall(r'^(?:本流程仅允许访问|本需求当前只开放) +\*\*(Prod|Beta) 环境\*\*', body, re.M)
        if len(titles) == 1 and len(set(titles + gates)) == 1:
            environment = titles[0].lower()
    digests = {path: hashlib.sha256(data).hexdigest() for path, data in files.items()}
    return dict(name=name, files=digests, version=version, environment=environment)


if __name__ == '__main__':
    try:
        print(json.dumps(inspect(sys.stdin.buffer.read(LIMIT + 1))))
    except Exception:
        sys.exit(1)
