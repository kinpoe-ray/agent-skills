"""Render the business menu from this run's probes. Permissions are never cached."""
import hashlib
import json
import os
import tempfile


MODES = {'word': 'Word', 'excel': 'Excel', 'slides': 'PPT', 'pdf': '文字 PDF', 'text': '文本', 'web': '网页与文档链接', 'ocr': '扫描 PDF 识字', 'browser': '动态网页', 'node': 'MCP 接入'}
DESTINATIONS = {'task': '按本次任务', 'markdown': '只交付可追溯 Markdown', 'docs': '按授权入库并更新同一来源'}


def audience_dir(root, audience):
    key = hashlib.sha256(audience.encode()).hexdigest()
    return root / 'audiences' / key


def read_setting(directory, name, default):
    if directory:
        try:
            return json.loads((directory / name).read_text(encoding='utf-8'))
        except (FileNotFoundError, ValueError):
            pass
    return default


def write_setting(directory, name, value):
    directory.mkdir(parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile('w', encoding='utf-8', dir=directory, delete=False) as tmp:
        json.dump(value, tmp, ensure_ascii=False, indent=2)
    os.replace(tmp.name, directory / name)


def signature(tools):
    # Error text can include transient diagnostics. A changed version/path or
    # usability changes the choice, but a reworded diagnostic does not.
    facts = [(k, v['可用'], v.get('路径'), v.get('版本')) for k, v in sorted(tools.items())]
    return hashlib.sha256(json.dumps(facts, ensure_ascii=False).encode()).hexdigest()


def render(tools, destination, modes, docs_create, docs_update, dynamic_verified=False, mcp_verified=False):
    def available(key):
        return '可用' if tools[key]['可用'] else '需配置'

    def enhanced(keys, verified):
        if not all(tools[k]['可用'] for k in keys):
            return '需配置'
        return '可用' if verified else '尚未验证'

    def permission(evidence):
        return {'unknown': '尚未验证当前用户写权限', 'denied': '有限制，当前身份无目标写权限', 'verified': '可用，已核实当前用户在目标位置的写权限'}[evidence]

    link = available('web')
    if tools['web']['可用']:
        link = '有限制，部分 PDF 链接需核对原件'
    inputs = [f'{label}（{available(key)}）' for label, key in [('Word', 'word'), ('Excel', 'excel'), ('PPT', 'slides'), ('文字 PDF', 'pdf')]]
    inputs.extend(['文本（可用，UTF-8）', f'网页与文档链接（{link}）'])
    preferences = [f'{MODES[key]}默认{"使用" if enabled else "跳过"}' for key, enabled in modes.items()]
    preference_text = '；' + '、'.join(preferences) if preferences else ''
    return '\n'.join([
        '**读哪些资料**　' + '、'.join(inputs) + '。',
        f'**按需增强**　扫描 PDF 识字（{available("ocr")}）、动态网页（{enhanced(["web", "browser"], dynamic_verified)}）、MCP 接入其他工具（{enhanced(["web", "node"], mcp_verified)}）。',
        f'**结果去哪**　可追溯 Markdown（可用）；Multica Docs 入库（{permission(docs_create)}）、同源更新（{permission(docs_update)}）。当前默认：{DESTINATIONS[destination]}{preference_text}。',
        '可以说「只读 Word」「补齐 Excel 和 PPT」「只给我 Markdown」「沿用现有」或「稍后设置」。读取和交付方式可直接选；缺工具时先列明安装内容和位置，经你确认再补装。以后说「看看你能做什么」或「管理能力」即可。',
    ])
