"""Immutable, retryable storage for parser artifacts."""
from __future__ import annotations

import hashlib
import json
import shutil
import tempfile
from dataclasses import dataclass
from pathlib import Path

from parser_adapters import ParseResult


FORMAT_VERSION = 1


class ArtifactError(ValueError):
    """An artifact is incomplete, inconsistent, or conflicts with a prior result."""


@dataclass(frozen=True)
class ArtifactRecord:
    source_id: str
    version_id: str
    content_hash: str
    parser: str
    parser_version: str
    locator_support: tuple[str, ...]
    warnings: tuple[str, ...]
    body_sha256: str
    artifact_dir: Path
    content_path: Path
    manifest_path: Path


def write_artifact(vault: Path, result: ParseResult) -> ArtifactRecord:
    """Write one immutable artifact, or return the existing identical artifact."""

    vault = Path(vault).expanduser().resolve()
    artifact_dir = (
        vault / "_llm-system" / "artifacts" / result.source_id / result.version_id
    )
    content_path = artifact_dir / "content.md"
    manifest_path = artifact_dir / "artifact.json"
    if artifact_dir.exists():
        if not content_path.is_file() or not manifest_path.is_file():
            raise ArtifactError(f"解析产物目录不完整，拒绝覆盖：{artifact_dir}")
        existing = load_artifact(manifest_path)
        if (
            existing.content_hash != result.content_hash
            or existing.parser != result.parser
            or existing.parser_version != result.parser_version
            or existing.body_sha256 != _body_hash(result.body)
        ):
            raise ArtifactError(f"已有解析产物与当前结果冲突，拒绝覆盖：{artifact_dir}")
        return existing

    artifact_parent = artifact_dir.parent
    artifact_parent.mkdir(parents=True, exist_ok=True)
    stage = Path(tempfile.mkdtemp(prefix=f".{result.version_id}.", dir=artifact_parent))
    try:
        staged_content = stage / "content.md"
        staged_manifest = stage / "artifact.json"
        _write_text(staged_content, result.body)
        payload = {
            "format_version": FORMAT_VERSION,
            "source_id": result.source_id,
            "version_id": result.version_id,
            "content_hash": result.content_hash,
            "parser": result.parser,
            "parser_version": result.parser_version,
            "locator_support": list(result.locator_support),
            "warnings": list(result.warnings),
            "body_sha256": _body_hash(result.body),
            "content_path": "content.md",
        }
        _write_text(
            staged_manifest,
            json.dumps(payload, ensure_ascii=False, indent=2, sort_keys=True) + "\n",
        )
        try:
            stage.replace(artifact_dir)
        except FileExistsError:
            # Another process completed the same version while this one parsed.
            shutil.rmtree(stage, ignore_errors=True)
            return write_artifact(vault, result)
    except Exception:
        shutil.rmtree(stage, ignore_errors=True)
        raise

    return ArtifactRecord(
        source_id=result.source_id,
        version_id=result.version_id,
        content_hash=result.content_hash,
        parser=result.parser,
        parser_version=result.parser_version,
        locator_support=result.locator_support,
        warnings=result.warnings,
        body_sha256=_body_hash(result.body),
        artifact_dir=artifact_dir,
        content_path=content_path,
        manifest_path=manifest_path,
    )


def load_artifact(manifest_path: Path) -> ArtifactRecord:
    manifest_path = Path(manifest_path).expanduser().resolve()
    try:
        payload = json.loads(manifest_path.read_text(encoding="utf-8"))
    except (OSError, UnicodeError, json.JSONDecodeError) as exc:
        raise ArtifactError(f"无法读取 artifact manifest：{manifest_path}：{exc}") from exc
    if not isinstance(payload, dict) or payload.get("format_version") != FORMAT_VERSION:
        raise ArtifactError(f"不支持的 artifact manifest：{manifest_path}")
    required = {
        "format_version",
        "source_id",
        "version_id",
        "content_hash",
        "parser",
        "parser_version",
        "locator_support",
        "warnings",
        "body_sha256",
        "content_path",
    }
    if set(payload) != required or not all(
        isinstance(payload[key], str)
        for key in (
            "source_id",
            "version_id",
            "content_hash",
            "parser",
            "parser_version",
            "body_sha256",
            "content_path",
        )
    ):
        raise ArtifactError(f"artifact manifest 字段无效：{manifest_path}")
    if not _string_list(payload["locator_support"]) or not _string_list(payload["warnings"]):
        raise ArtifactError(f"artifact manifest 列表字段无效：{manifest_path}")
    artifact_dir = manifest_path.parent
    content_path = artifact_dir / payload["content_path"]
    if not content_path.is_file():
        raise ArtifactError(f"artifact content 不存在：{content_path}")
    actual_hash = _body_hash(content_path.read_text(encoding="utf-8"))
    if actual_hash != payload["body_sha256"]:
        raise ArtifactError(f"artifact content 哈希不匹配：{content_path}")
    return ArtifactRecord(
        source_id=payload["source_id"],
        version_id=payload["version_id"],
        content_hash=payload["content_hash"],
        parser=payload["parser"],
        parser_version=payload["parser_version"],
        locator_support=tuple(payload["locator_support"]),
        warnings=tuple(payload["warnings"]),
        body_sha256=payload["body_sha256"],
        artifact_dir=artifact_dir,
        content_path=content_path,
        manifest_path=manifest_path,
    )


def _body_hash(body: str) -> str:
    return hashlib.sha256(body.encode("utf-8")).hexdigest()


def _string_list(value: object) -> bool:
    return isinstance(value, list) and all(isinstance(item, str) for item in value)


def _write_text(path: Path, content: str) -> None:
    with path.open("w", encoding="utf-8", newline="\n") as handle:
        handle.write(content)
        handle.flush()
