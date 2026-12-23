"""Preview or explicitly publish generated Wiki pages to Multica Docs."""
from __future__ import annotations

import argparse
import json
import os
import posixpath
import re
import subprocess
import sys
import tempfile
from dataclasses import dataclass
from pathlib import Path
from typing import Mapping

from review_store import ReviewError, list_review_items, unresolved_items


LINK = re.compile(r"\[([^\]]*)\]\(([^)\s]+)\)")
ABSOLUTE_LINK_SCHEMES = ("http://", "https://", "mention://", "mailto:")


class PublishError(ValueError):
    """Publishing is blocked or the external publisher rejected a request."""


@dataclass(frozen=True)
class PublishPage:
    relative_path: str
    title: str
    stable_key: str
    content_path: Path


@dataclass(frozen=True)
class PublishPreview:
    vault: Path
    workspace_id: str
    pages: tuple[PublishPage, ...]
    blocked_review_ids: tuple[str, ...]

    @property
    def publishable(self) -> bool:
        return not self.blocked_review_ids


@dataclass(frozen=True)
class PublishResult:
    published: int
    created: int
    updated: int
    pages: tuple[str, ...]


def render_for_multica(
    body: str, *, page_path: str, stable_key: str, doc_ids: Mapping[str, str]
) -> str:
    """Adapt one generated page for Multica Docs.

    Multica stores a page as it was written on create but re-serializes it on
    update, which turns a front matter block into a heading. The block is
    replaced by one searchable identity line. A relative link to another
    published page becomes a reference to that doc. Any other relative link
    keeps its text only, because it cannot resolve inside Multica.
    """

    content = _strip_front_matter(body)
    directory = posixpath.dirname(page_path)

    def rewrite(match: re.Match[str]) -> str:
        text, target = match.group(1), match.group(2)
        if target.startswith(ABSOLUTE_LINK_SCHEMES):
            return match.group(0)
        path = target.partition("#")[0]
        if not path:
            return match.group(0)
        doc_id = doc_ids.get(posixpath.normpath(posixpath.join(directory, path)))
        return f"[{text}](mention://doc/{doc_id})" if doc_id else text

    return f"来源标识 `{stable_key}`\n\n{LINK.sub(rewrite, content).lstrip(chr(10))}"


def _strip_front_matter(body: str) -> str:
    if not body.startswith("---\n"):
        return body
    closing = body.find("\n---\n", 4)
    return body if closing == -1 else body[closing + 5 :]


ESCAPED_PUNCTUATION = re.compile(r"\\([!-/:-@\[-`{-~])")


def _loose(text: str) -> str:
    """Drop the escapes and layout Multica adds or removes when it rewrites a page."""

    text = ESCAPED_PUNCTUATION.sub(r"\1", text)
    lines = []
    for line in re.sub(r"[ \t]+", "", text).splitlines():
        if not line or line == ">":
            continue
        if re.fullmatch(r"\|[-:|]+\|", line):
            line = re.sub(r"-{2,}", "-", line)
        lines.append(line)
    return "\n".join(lines)


class MulticaClient:
    def __init__(self, *, executable: str | None = None):
        self.executable = executable or os.environ.get("MULTICA_CLI_PATH", "multica")

    def _run(self, *args: str, content: str | None = None) -> dict:
        completed = subprocess.run(
            [self.executable, *args, "--output", "json"],
            input=content,
            capture_output=True,
            encoding="utf-8",
            errors="replace",
            check=False,
        )
        if completed.returncode:
            raise PublishError(completed.stderr.strip() or "Multica CLI 调用失败")
        try:
            return json.loads(completed.stdout)
        except json.JSONDecodeError as exc:
            raise PublishError(f"Multica CLI 返回的不是 JSON：{completed.stdout[:200]}") from exc

    def list_docs(self, workspace_id: str) -> list[dict]:
        payload = self._run("--workspace-id", workspace_id, "doc", "list")
        docs = payload.get("docs") if isinstance(payload, dict) else None
        if not isinstance(docs, list):
            raise PublishError("Multica doc list 返回缺少 docs")
        return docs

    def find(self, workspace_id: str, stable_key: str, title: str) -> dict | None:
        """Return the one doc this page owns, or None when it was never published."""

        candidates = self._search_candidates(workspace_id, stable_key)
        matches = [doc for doc in candidates if doc.get("title") == title]
        if not matches:
            matches = [
                doc
                for doc in candidates
                if stable_key in self._content(workspace_id, doc.get("id"))
            ]
        if len(matches) > 1:
            raise PublishError(f"稳定标识匹配到多个 Doc：{stable_key}")
        if matches:
            return matches[0]
        titled = [doc for doc in self.list_docs(workspace_id) if doc.get("title") == title]
        if len(titled) > 1:
            raise PublishError(f"标题匹配到多个 Doc：{title}")
        return titled[0] if titled else None

    def create(self, *, workspace_id: str, title: str, content: str, message: str) -> str:
        payload = self._run(
            "--workspace-id", workspace_id, "doc", "create",
            "--title", title, "--content-stdin", "--message", message,
            content=content,
        )
        doc_id = payload.get("id") if isinstance(payload, dict) else None
        if not isinstance(doc_id, str) or not doc_id:
            titled = [doc for doc in self.list_docs(workspace_id) if doc.get("title") == title]
            if len(titled) != 1 or not titled[0].get("id"):
                raise PublishError(f"创建后无法确认 Doc：{title}")
            doc_id = titled[0]["id"]
        return doc_id

    def update(self, *, workspace_id: str, doc_id: str, content: str, message: str) -> bool:
        """Write ``content`` to an existing doc. Return False when it is already there."""

        payload = self._run("--workspace-id", workspace_id, "doc", "get", doc_id)
        live = payload.get("content") if isinstance(payload, dict) else None
        if not isinstance(live, str):
            raise PublishError(f"读取 Doc 正文失败：{doc_id}")
        if _loose(live) == _loose(content):
            return False
        # `doc update` merges paragraph by paragraph and refused some rewrites of a
        # page nobody else had touched. `doc edit` applies to the live page and
        # writes nothing when the quoted text is gone. Quoting the whole page makes
        # that a full replacement that stops when someone has edited the page.
        with tempfile.TemporaryDirectory(prefix="llm-wiki-publish-") as directory:
            old_file = Path(directory) / "old.md"
            new_file = Path(directory) / "new.md"
            old_file.write_text(live, encoding="utf-8", newline="\n")
            new_file.write_text(content, encoding="utf-8", newline="\n")
            self._run(
                "--workspace-id", workspace_id, "doc", "edit", doc_id,
                "--old-file", str(old_file), "--new-file", str(new_file), "--message", message,
            )
        return True

    def _content(self, workspace_id: str, doc_id: object) -> str:
        if not doc_id:
            return ""
        payload = self._run("--workspace-id", workspace_id, "doc", "get", str(doc_id))
        content = payload.get("content") if isinstance(payload, dict) else None
        return content if isinstance(content, str) else ""

    def _search_candidates(self, workspace_id: str, query: str) -> list[dict]:
        payload = self._run("--workspace-id", workspace_id, "doc", "search", query)
        candidates = (
            payload if isinstance(payload, list) else payload.get("docs", payload.get("results", []))
        )
        if not isinstance(candidates, list):
            raise PublishError("Multica search 返回缺少 docs/results")
        return [doc for doc in candidates if isinstance(doc, dict)]


def build_preview(vault: Path, workspace_id: str) -> PublishPreview:
    vault = Path(vault).expanduser().resolve()
    generated = vault / "_llm-wiki" / "generated"
    if not generated.is_dir() or not (generated / ".llm-generated").is_file():
        raise PublishError(f"找不到带生成标记的 Wiki 目录：{generated}")
    pages = []
    for path in sorted(generated.rglob("*.md")):
        relative = path.relative_to(generated).as_posix()
        if relative == "review.md":
            continue
        pages.append(
            PublishPage(
                relative_path=relative,
                title=f"LLM Wiki · {relative}",
                stable_key=f"llm-wiki:{relative}",
                content_path=path,
            )
        )
    try:
        blocked = tuple(item.review_id for item in unresolved_items(list_review_items(vault)))
    except ReviewError as exc:
        raise PublishError(str(exc)) from exc
    return PublishPreview(
        vault=vault,
        workspace_id=workspace_id,
        pages=tuple(pages),
        blocked_review_ids=blocked,
    )


def publish_preview(
    preview: PublishPreview,
    client: MulticaClient,
    *,
    confirm: bool,
    message: str = "Publish generated LLM Wiki page",
) -> PublishResult:
    if preview.blocked_review_ids:
        raise PublishError(
            "仍有未处理审核项，禁止发布：" + ", ".join(preview.blocked_review_ids)
        )
    if not confirm:
        raise PublishError("发布需要显式确认。CLI 请加 --confirm。")

    def render(page: PublishPage, doc_ids: dict[str, str]) -> str:
        return render_for_multica(
            page.content_path.read_text(encoding="utf-8"),
            page_path=page.relative_path,
            stable_key=page.stable_key,
            doc_ids=doc_ids,
        )

    # Every doc must exist before a page can link to its siblings.
    doc_ids: dict[str, str] = {}
    created: dict[str, str] = {}
    for page in preview.pages:
        existing = client.find(preview.workspace_id, page.stable_key, page.title)
        if existing is not None:
            doc_id = existing.get("id")
            if not doc_id:
                raise PublishError(f"搜索结果缺少 Doc ID：{page.stable_key}")
            if doc_id in doc_ids.values():
                raise PublishError(f"多个页面匹配到同一个 Doc：{page.stable_key}")
            doc_ids[page.relative_path] = doc_id
            continue
        content = render(page, doc_ids)
        doc_ids[page.relative_path] = client.create(
            workspace_id=preview.workspace_id,
            title=page.title,
            content=content,
            message=f"{message} · {page.stable_key}",
        )
        created[page.relative_path] = content

    updated = 0
    for page in preview.pages:
        content = render(page, doc_ids)
        if created.get(page.relative_path) == content:
            continue
        if client.update(
            workspace_id=preview.workspace_id,
            doc_id=doc_ids[page.relative_path],
            content=content,
            message=f"{message} · {page.stable_key}",
        ):
            updated += 1
    return PublishResult(
        published=len(preview.pages),
        created=len(created),
        updated=updated,
        pages=tuple(page.relative_path for page in preview.pages),
    )


def _parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(description="预览或明确发布生成的 Wiki 到 Multica Docs。")
    commands = parser.add_subparsers(dest="command", required=True)
    for name in ("preview", "publish"):
        command = commands.add_parser(name)
        command.add_argument("--vault", required=True, type=Path)
        command.add_argument("--workspace-id", required=True)
    publish = commands.choices["publish"]
    publish.add_argument("--confirm", action="store_true", help="确认实际调用 Multica CLI")
    publish.add_argument("--message", default="Publish generated LLM Wiki page")
    publish.add_argument("--multica-cli", help="覆盖 MULTICA_CLI_PATH")
    return parser


def main(argv: list[str] | None = None) -> int:
    for stream in (sys.stdout, sys.stderr):
        if hasattr(stream, "reconfigure"):
            stream.reconfigure(encoding="utf-8")
    args = _parser().parse_args(argv)
    try:
        preview = build_preview(args.vault, args.workspace_id)
        if args.command == "preview":
            print(json.dumps({
                "workspace_id": preview.workspace_id,
                "publishable": preview.publishable,
                "blocked_review_ids": list(preview.blocked_review_ids),
                "pages": [page.__dict__ | {"content_path": str(page.content_path)} for page in preview.pages],
            }, ensure_ascii=False, indent=2))
            return 0
        client = MulticaClient(executable=args.multica_cli)
        result = publish_preview(preview, client, confirm=args.confirm, message=args.message)
    except (OSError, PublishError, ReviewError, subprocess.SubprocessError) as exc:
        print(f"publish 失败：{exc}", file=sys.stderr)
        return 2
    print(json.dumps(
        {
            "published": result.published,
            "created": result.created,
            "updated": result.updated,
            "pages": list(result.pages),
        },
        ensure_ascii=False, indent=2,
    ))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
