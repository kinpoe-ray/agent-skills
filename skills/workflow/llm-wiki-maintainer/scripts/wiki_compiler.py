"""Compile rebuildable Wiki drafts from the source registry and parser artifacts."""
from __future__ import annotations

import json
import re
import shutil
import tempfile
from dataclasses import dataclass, field
from pathlib import Path
from urllib.parse import quote

from artifact_store import ArtifactError, load_artifact
from source_reconciliation import FileSnapshot, Registry, SourceRecord, SourceVersion


GENERATED_DIR = Path("_llm-wiki") / "generated"
GENERATED_MARKER = ".llm-generated"
MARKER_TEXT = "llm-wiki-maintainer: generated. Rebuild with compile.py. Do not edit by hand.\n"


@dataclass(frozen=True)
class WikiCompileResult:
    generated_pages: int
    review_items: int
    generated_dir: Path
    pages: tuple[str, ...] = ()


@dataclass
class _Draft:
    """One source with the evidence a draft may cite."""

    source: SourceRecord
    version: SourceVersion
    artifact_dir: Path | None = None
    excerpt_lines: list[str] = field(default_factory=list)
    issues: list[str] = field(default_factory=list)


def compile_wiki(vault: Path, registry: Registry) -> WikiCompileResult:
    """Rebuild the generated Wiki directory from the registry."""

    vault = Path(vault).expanduser().resolve()
    generated_dir = vault / GENERATED_DIR
    if generated_dir.exists():
        if not (generated_dir / GENERATED_MARKER).is_file():
            raise ValueError(
                f"目录没有生成标记，拒绝覆盖：{generated_dir}。"
                "请先移走其中的人工内容。"
            )
        if not generated_dir.is_dir():
            raise ValueError(f"generated 路径不是目录：{generated_dir}")

    drafts = _collect_drafts(vault, registry)
    pages = _render_pages(drafts, registry)
    review_items = sum(len(draft.issues) for draft in drafts)

    stage_parent = generated_dir.parent
    stage_parent.mkdir(parents=True, exist_ok=True)
    stage = Path(tempfile.mkdtemp(prefix=".generated.", dir=stage_parent))
    backup: Path | None = None
    try:
        for relative, body in pages.items():
            target = stage / relative
            target.parent.mkdir(parents=True, exist_ok=True)
            _write(target, body)
        _write(stage / GENERATED_MARKER, MARKER_TEXT)
        if generated_dir.exists():
            previous = generated_dir.with_name(generated_dir.name + ".previous")
            if previous.exists():
                if not (previous / GENERATED_MARKER).is_file():
                    raise ValueError(
                        f"备份目录没有生成标记，拒绝删除：{previous}。请先移走其中的人工内容。"
                    )
                shutil.rmtree(previous)
            generated_dir.rename(previous)
            # Only a directory this run moved aside may be removed in finally.
            backup = previous
        try:
            stage.rename(generated_dir)
        except OSError:
            if backup is not None and backup.exists() and not generated_dir.exists():
                backup.rename(generated_dir)
            raise
    except Exception:
        shutil.rmtree(stage, ignore_errors=True)
        raise
    finally:
        if backup is not None and backup.exists() and generated_dir.is_dir():
            shutil.rmtree(backup, ignore_errors=True)

    return WikiCompileResult(
        generated_pages=len(pages),
        review_items=review_items,
        generated_dir=generated_dir,
        pages=tuple(sorted(pages)),
    )


def _collect_drafts(vault: Path, registry: Registry) -> list[_Draft]:
    drafts: list[_Draft] = []
    for source_id in sorted(registry.sources):
        source = registry.sources[source_id]
        if source.status == "archived":
            continue
        if not source.version_ids:
            drafts.append(_Draft(source=source, version=_empty_version(source), issues=["来源没有版本记录"]))
            continue
        version = registry.versions[source.version_ids[-1]]
        draft = _Draft(source=source, version=version)
        if source.status == "missing":
            draft.issues.append("原件已无法找到，草稿内容来自上一次解析产物")
        if version.artifact_path is None:
            draft.issues.append("尚未解析：没有可引用的正文")
            drafts.append(draft)
            continue
        manifest_path = vault / version.artifact_path
        try:
            artifact = load_artifact(manifest_path)
            content = artifact.content_path.read_text(encoding="utf-8")
        except (ArtifactError, OSError) as exc:
            draft.issues.append(f"解析产物不可读：{exc}")
            drafts.append(draft)
            continue
        draft.artifact_dir = artifact.artifact_dir
        draft.excerpt_lines = _excerpt_lines(content)
        draft.issues.extend(
            f"解析警告：{warning}" for warning in version.warnings
        )
        draft.issues.extend(
            f"解析警告：{warning}"
            for warning in artifact.warnings
            if warning not in version.warnings
        )
        drafts.append(draft)
    return drafts


def _empty_version(source: SourceRecord) -> SourceVersion:
    return SourceVersion(
        version_id="",
        source_id=source.source_id,
        content_hash="",
        snapshot=FileSnapshot(
            path="", size=None, modified_at_ns=None, content_hash=None, media_type=None
        ),
        discovered_at_ns=0,
    )


def _excerpt_lines(content: str) -> list[str]:
    lines = [line.strip() for line in content.splitlines()]
    excerpt: list[str] = []
    for line in lines:
        if not line or line.startswith("来源标识") or line.startswith("原件 <"):
            continue
        if re.match(r"^(原件|抓取正文) SHA-256", line) or line.startswith("提取方式"):
            continue
        excerpt.append(line)
        if len(excerpt) >= 12:
            break
    return excerpt


def _render_pages(drafts: list[_Draft], registry: Registry) -> dict[str, str]:
    pages: dict[str, str] = {}
    pages["00-首页.md"] = _home_page(drafts)
    pages["review.md"] = _review_page(drafts)
    pages["index/sources.md"] = _source_index(drafts)
    pages["index/path-index.md"] = _path_index(drafts)
    pages["index/timeline.md"] = _timeline(drafts)
    for draft in drafts:
        pages[f"sources/{draft.source.source_id}.md"] = _source_page(draft)
    return pages


def _frontmatter(draft: _Draft, title: str) -> str:
    version = draft.version
    return "\n".join(
        [
            "---",
            "type: source",
            f"title: {json.dumps(title, ensure_ascii=False)}",
            f"source_id: {draft.source.source_id}",
            f"version_id: {version.version_id}",
            f"content_hash: {version.content_hash}",
            f"status: {draft.source.status}",
            f"artifact: {version.artifact_path or ''}",
            f"locator_support: {json.dumps(version.locator_support, ensure_ascii=False)}",
            "wiki_status: generated",
            "---",
            "",
        ]
    )


def _home_page(drafts: list[_Draft]) -> str:
    lines = [
        "---",
        "type: wiki_home",
        "wiki_status: generated",
        "---",
        "",
        "# 资料来源草稿",
        "",
        "本页由 compile.py 生成，可以随时重建。手工补充请写到 `_llm-wiki/curated/`。",
        "",
        "## 入口",
        "",
        "- [来源索引](index/sources.md)",
        "- [路径线索索引](index/path-index.md)",
        "- [时间线](index/timeline.md)",
        "- [待审核](review.md)",
        "",
        "## 全部来源",
        "",
    ]
    if not drafts:
        lines.append("暂无来源。先运行 scan.py 和 parse.py。")
    for draft in drafts:
        lines.append(
            f"- [{_display_name(draft)}](sources/{quote(draft.source.source_id)}.md) · "
            f"`{draft.source.source_id}`"
        )
    return "\n".join(lines) + "\n"


def _display_name(draft: _Draft) -> str:
    path = draft.source.current_paths[0] if draft.source.current_paths else draft.version.snapshot.path
    if not path:
        return draft.source.source_id
    return Path(path).name or path


def _source_index(drafts: list[_Draft]) -> str:
    lines = [
        "---",
        "type: index",
        "wiki_status: generated",
        "---",
        "",
        "# 来源索引",
        "",
        "| 来源 | 文件 | 版本 | 状态 | 解析 |",
        "|---|---|---|---|---|",
    ]
    for draft in drafts:
        version = draft.version
        path = draft.source.current_paths[0] if draft.source.current_paths else version.snapshot.path
        parser = version.parser or "未解析"
        name = path.replace("|", "\\|")
        lines.append(
            f"| [`{draft.source.source_id}`](../sources/{quote(draft.source.source_id)}.md) "
            f"| {name} | `{version.version_id}` | {draft.source.status} | {parser} |"
        )
    return "\n".join(lines) + "\n"


def _path_index(drafts: list[_Draft]) -> str:
    groups: dict[str, list[_Draft]] = {}
    for draft in drafts:
        path = draft.source.current_paths[0] if draft.source.current_paths else draft.version.snapshot.path
        if not path:
            continue
        parent_path = Path(path).parent.as_posix()
        parent = "根目录" if parent_path == "." else parent_path
        groups.setdefault(parent, []).append(draft)
    lines = [
        "---",
        "type: index",
        "wiki_status: generated",
        "---",
        "",
        "# 路径线索索引",
        "",
        "文件夹只表示用户存放资料的位置，不代表项目、主题或权限归属。",
        "",
    ]
    for parent in sorted(groups):
        lines.append(f"## {parent}")
        lines.append("")
        for draft in groups[parent]:
            lines.append(
                f"- [{_display_name(draft)}](../sources/{quote(draft.source.source_id)}.md) · "
                f"`{draft.source.source_id}`"
            )
        lines.append("")
    return "\n".join(lines).rstrip() + "\n"


def _timeline(drafts: list[_Draft]) -> str:
    entries = sorted(
        (draft for draft in drafts if draft.version.snapshot.modified_at_ns),
        key=lambda draft: (draft.version.snapshot.modified_at_ns or 0, draft.source.source_id),
        reverse=True,
    )
    lines = [
        "---",
        "type: index",
        "wiki_status: generated",
        "---",
        "",
        "# 时间线",
        "",
        "时间来自原件的文件修改时间，只用于排序，不代表资料内容的生效日期。",
        "",
    ]
    for draft in entries:
        lines.append(
            f"- {_date(draft.version.snapshot.modified_at_ns)} · "
            f"[{_display_name(draft)}](../sources/{quote(draft.source.source_id)}.md) · "
            f"`{draft.source.source_id}`"
        )
    if not entries:
        lines.append("暂无可排序的来源。")
    return "\n".join(lines) + "\n"


def _review_page(drafts: list[_Draft]) -> str:
    lines = [
        "---",
        "type: review",
        "wiki_status: generated",
        "---",
        "",
        "# 待审核",
        "",
        "以下事项需要人工处理，编译器不会替你决定。",
        "",
    ]
    any_item = False
    for draft in drafts:
        if not draft.issues:
            continue
        any_item = True
        lines.append(
            f"## {_display_name(draft)} · `{draft.source.source_id}`"
        )
        lines.append("")
        for issue in draft.issues:
            lines.append(f"- {issue}（待人工处理）")
        lines.append("")
    if not any_item:
        lines.append("当前没有待审核事项。")
    return "\n".join(lines).rstrip() + "\n"


def _source_page(draft: _Draft) -> str:
    lines = [
        _frontmatter(draft, _display_name(draft)).rstrip("\n"),
        "",
        f"# {_display_name(draft)}",
        "",
        "本页是编译器生成的来源草稿，只整理解析产物中的原文，不新增结论。",
        "",
        "## 当前路径",
        "",
    ]
    for path in draft.source.current_paths or [draft.version.snapshot.path]:
        if path:
            lines.append(f"- `{path}`")
    lines.extend(
        [
            "",
            "## 来源与版本",
            "",
            f"- `source_id`：`{draft.source.source_id}`",
            f"- `version_id`：`{draft.version.version_id}`",
            f"- 原件 SHA-256：`{draft.version.content_hash}`",
            f"- 解析器：{draft.version.parser or '未解析'}",
        ]
    )
    if draft.version.artifact_path:
        lines.append(f"- 解析产物：`{draft.version.artifact_path}`")
    lines.extend(["", "## 原文摘录", ""])
    if draft.excerpt_lines:
        lines.extend(f"> {line}" for line in draft.excerpt_lines)
    else:
        lines.append("没有可引用的解析正文。")
    if draft.issues:
        lines.extend(["", "## 待确认", ""])
        lines.extend(f"- {issue}" for issue in draft.issues)
    lines.extend(
        [
            "",
            "## 依据",
            "",
            f"- 解析产物：`{draft.version.artifact_path or '无'}`",
            f"- 原件位置：`{draft.version.snapshot.path or '未知'}`",
            f"- 可用定位：{', '.join(draft.version.locator_support) or '无'}",
        ]
    )
    return "\n".join(lines) + "\n"


def _date(modified_at_ns: int | None) -> str:
    import datetime as _datetime

    if not modified_at_ns:
        return "未知时间"
    moment = _datetime.datetime.fromtimestamp(modified_at_ns / 1_000_000_000)
    return moment.strftime("%Y-%m-%d %H:%M")


def _write(path: Path, content: str) -> None:
    with path.open("w", encoding="utf-8", newline="\n") as handle:
        handle.write(content)
