"""Parser adapters that turn one source version into provenance-bearing Markdown."""
from __future__ import annotations

import hashlib
import os
import subprocess
import sys
import tempfile
from dataclasses import dataclass, replace
from pathlib import Path
from typing import Protocol, Sequence

from source_reconciliation import SourceVersion


class ParseError(ValueError):
    """The source cannot be parsed without losing its provenance."""


@dataclass(frozen=True)
class ParseRequest:
    source_path: Path
    source_version: SourceVersion
    original: str | None = None
    ocr: bool = False
    content: bytes | None = None


@dataclass(frozen=True)
class ParseResult:
    source_id: str
    version_id: str
    source_path: str
    content_hash: str
    body: str
    parser: str
    parser_version: str
    locator_support: tuple[str, ...]
    warnings: tuple[str, ...] = ()


class ParserAdapter(Protocol):
    name: str

    def can_handle(self, path: Path) -> bool:
        ...

    def parse(self, request: ParseRequest) -> ParseResult:
        ...


class ParserRegistry:
    def __init__(self, adapters: Sequence[ParserAdapter]):
        self.adapters = tuple(adapters)

    def parse(self, request: ParseRequest) -> ParseResult:
        path = Path(request.source_path)
        try:
            content = path.read_bytes()
        except OSError as exc:
            raise ParseError(f"无法读取来源：{path}：{exc}") from exc
        actual_hash = hashlib.sha256(content).hexdigest()
        if actual_hash != request.source_version.content_hash:
            raise ParseError(
                f"来源在扫描后已变化：{path}，请先重新运行 scan 更新 manifest"
            )
        adapter = next(
            (item for item in self.adapters if item.can_handle(path)), None
        )
        if adapter is None:
            names = ", ".join(getattr(item, "name", type(item).__name__) for item in self.adapters)
            raise ParseError(f"没有适配器支持 {path.suffix or '无扩展名'}，当前适配器：{names}")
        return adapter.parse(replace(request, content=content))


class TextAdapter:
    name = "builtin.text"
    version = "1"

    def can_handle(self, path: Path) -> bool:
        return path.suffix.lower() in {".md", ".txt"}

    def parse(self, request: ParseRequest) -> ParseResult:
        content = request.content
        if content is None:
            raise ParseError("TextAdapter 缺少已校验的文件内容")
        try:
            body = content.decode("utf-8-sig")
        except UnicodeDecodeError as exc:
            raise ParseError(f"文本不是 UTF-8：{request.source_path}") from exc
        body = body.replace("\r\n", "\n").replace("\r", "\n")
        if not body.strip():
            raise ParseError(f"来源正文为空：{request.source_path}")
        return ParseResult(
            source_id=request.source_version.source_id,
            version_id=request.source_version.version_id,
            source_path=request.source_version.snapshot.path,
            content_hash=request.source_version.content_hash,
            body=body,
            parser=self.name,
            parser_version=self.version,
            locator_support=("line",),
        )


class FirecrawlLocalAdapter:
    name = "firecrawl-local"
    version = "external"
    default_extensions = frozenset({".docx", ".xlsx", ".pptx", ".pdf"})

    def __init__(
        self,
        extract_script: Path,
        *,
        python: str | Path = sys.executable,
        extensions: set[str] | None = None,
    ):
        self.extract_script = Path(extract_script).resolve()
        self.python = str(python)
        self.extensions = frozenset(extensions or self.default_extensions)

    def can_handle(self, path: Path) -> bool:
        return path.suffix.lower() in self.extensions

    def parse(self, request: ParseRequest) -> ParseResult:
        if not self.extract_script.is_file():
            raise ParseError(f"找不到 Firecrawl Local Docs 提取脚本：{self.extract_script}")
        original = request.original or request.source_path.resolve().as_uri()
        with tempfile.TemporaryDirectory(prefix="llm-wiki-extract-") as temp:
            output = Path(temp) / "extracted.md"
            command = [
                self.python,
                str(self.extract_script),
                str(request.source_path),
                "--source-id",
                request.source_version.source_id,
                "--original",
                original,
                "--output",
                str(output),
            ]
            if request.ocr:
                command.append("--ocr")
            completed = subprocess.run(
                command,
                capture_output=True,
                text=True,
                encoding="utf-8",
                errors="replace",
                check=False,
                timeout=180,
            )
            if completed.returncode == 1:
                detail = completed.stderr.strip() or "外部解析器失败"
                raise ParseError(detail)
            if not output.is_file():
                detail = completed.stderr.strip() or "外部解析器没有生成 Markdown"
                raise ParseError(detail)
            body = output.read_text(encoding="utf-8")
            if not body.strip():
                raise ParseError("外部解析器生成了空 Markdown")
            warnings = []
            if completed.returncode != 0:
                warnings.append(
                    f"外部解析器返回退出码 {completed.returncode}，结果可能需要核对"
                )
            return ParseResult(
                source_id=request.source_version.source_id,
                version_id=request.source_version.version_id,
                source_path=request.source_version.snapshot.path,
                content_hash=request.source_version.content_hash,
                body=body,
                parser=self.name,
                parser_version=self.version,
                locator_support=_locator_support(request.source_path),
                warnings=tuple(warnings),
            )


def default_registry(extract_script: Path | None = None) -> ParserRegistry:
    adapters: list[ParserAdapter] = [TextAdapter()]
    script = extract_script or _discover_extract_script()
    if script is not None and script.is_file():
        adapters.append(FirecrawlLocalAdapter(script))
    return ParserRegistry(adapters)


def _discover_extract_script() -> Path | None:
    configured = os.environ.get("LLM_WIKI_FIRECRAWL_EXTRACT")
    if configured:
        return Path(configured)
    # The sibling Skill sits in the same bucket of the skills repository. Discovery
    # stays optional: an installed copy without it only uses the builtin adapters.
    sibling = (
        Path(__file__).resolve().parents[2]
        / "firecrawl-local-docs"
        / "scripts"
        / "extract.py"
    )
    return sibling if sibling.is_file() else None


def _locator_support(path: Path) -> tuple[str, ...]:
    return {
        ".pdf": ("page",),
        ".xlsx": ("sheet", "cell"),
        ".pptx": ("slide",),
        ".docx": ("paragraph", "table_cell"),
    }.get(path.suffix.lower(), ("line",))
