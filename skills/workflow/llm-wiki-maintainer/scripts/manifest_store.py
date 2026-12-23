"""Persistence for the local LLM Wiki source registry."""
from __future__ import annotations

import json
import os
import tempfile
from pathlib import Path
from typing import Callable

from source_reconciliation import (
    FileSnapshot,
    Registry,
    SourceRecord,
    SourceVersion,
)


FORMAT_VERSION = 1


class ManifestError(ValueError):
    """The manifest is missing required fields or uses an unknown format."""


def load_manifest(path: Path) -> Registry:
    """Load a registry, returning an empty one when the manifest is absent."""

    path = Path(path)
    if not path.exists():
        return Registry.empty()
    try:
        payload = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, UnicodeError, json.JSONDecodeError) as exc:
        raise ManifestError(f"无法读取 manifest：{path}：{exc}") from exc
    return _registry_from_payload(payload, path)


def write_manifest(
    path: Path,
    registry: Registry,
    *,
    replace: Callable[[str, str], None] = os.replace,
) -> None:
    """Atomically write a deterministic JSON manifest."""

    write_json_atomic(path, _payload_from_registry(registry), replace=replace)


def write_json_atomic(
    path: Path,
    payload: dict,
    *,
    replace: Callable[[str, str], None] = os.replace,
) -> None:
    """Atomically write deterministic JSON beside the destination path."""

    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    temporary_path: str | None = None
    try:
        with tempfile.NamedTemporaryFile(
            mode="w",
            encoding="utf-8",
            dir=path.parent,
            prefix=f".{path.name}.",
            suffix=".tmp",
            delete=False,
        ) as temporary:
            temporary_path = temporary.name
            json.dump(payload, temporary, ensure_ascii=False, indent=2, sort_keys=True)
            temporary.write("\n")
            temporary.flush()
            os.fsync(temporary.fileno())
        replace(temporary_path, str(path))
        temporary_path = None
    finally:
        if temporary_path is not None:
            try:
                os.unlink(temporary_path)
            except FileNotFoundError:
                pass


def _payload_from_registry(registry: Registry) -> dict:
    return {
        "format_version": FORMAT_VERSION,
        "next_ids": {
            "source": registry.next_source_number,
            "version": registry.next_version_number,
        },
        "sources": {
            source_id: {
                "source_id": source.source_id,
                "current_paths": list(source.current_paths),
                "version_ids": list(source.version_ids),
                "status": source.status,
            }
            for source_id, source in sorted(registry.sources.items())
        },
        "versions": {
            version_id: {
                "version_id": version.version_id,
                "source_id": version.source_id,
                "content_hash": version.content_hash,
                "snapshot": {
                    "path": version.snapshot.path,
                    "size": version.snapshot.size,
                    "modified_at_ns": version.snapshot.modified_at_ns,
                    "content_hash": version.snapshot.content_hash,
                    "media_type": version.snapshot.media_type,
                    "read_error": version.snapshot.read_error,
                },
                "discovered_at_ns": version.discovered_at_ns,
                "warnings": list(version.warnings),
                "parser": version.parser,
                "parser_version": version.parser_version,
                "artifact_path": version.artifact_path,
                "locator_support": list(version.locator_support),
            }
            for version_id, version in sorted(registry.versions.items())
        },
    }


def _registry_from_payload(payload: object, path: Path) -> Registry:
    if not isinstance(payload, dict):
        raise ManifestError(f"manifest 顶层必须是对象：{path}")
    if payload.get("format_version") != FORMAT_VERSION:
        raise ManifestError(
            f"不支持的 manifest format_version：{payload.get('format_version')!r}：{path}"
        )
    sources = payload.get("sources")
    versions = payload.get("versions")
    next_ids = payload.get("next_ids")
    if not isinstance(sources, dict) or not isinstance(versions, dict):
        raise ManifestError(f"manifest 缺少 sources 或 versions 对象：{path}")
    if next_ids is not None and (
        not isinstance(next_ids, dict)
        or not _valid_counter(next_ids.get("source"))
        or not _valid_counter(next_ids.get("version"))
    ):
        raise ManifestError(f"manifest next_ids 无效：{path}")

    registry = Registry.empty()
    try:
        for source_id, raw in sources.items():
            if not isinstance(raw, dict) or raw.get("source_id") != source_id:
                raise ManifestError(f"source 记录无效：{source_id!r}：{path}")
            current_paths = raw.get("current_paths")
            version_ids = raw.get("version_ids")
            status = raw.get("status")
            if (
                not isinstance(current_paths, list)
                or not all(isinstance(item, str) for item in current_paths)
                or not isinstance(version_ids, list)
                or not all(isinstance(item, str) for item in version_ids)
                or status not in {"active", "missing", "archived"}
            ):
                raise ManifestError(f"source 字段无效：{source_id!r}：{path}")
            registry.sources[source_id] = SourceRecord(
                source_id=source_id,
                current_paths=current_paths,
                version_ids=version_ids,
                status=status,
            )

        for version_id, raw in versions.items():
            if not isinstance(raw, dict) or raw.get("version_id") != version_id:
                raise ManifestError(f"version 记录无效：{version_id!r}：{path}")
            snapshot = raw.get("snapshot")
            if not isinstance(snapshot, dict):
                raise ManifestError(f"version snapshot 无效：{version_id!r}：{path}")
            required_snapshot = {
                "path",
                "size",
                "modified_at_ns",
                "content_hash",
                "media_type",
                "read_error",
            }
            if set(snapshot) != required_snapshot or not isinstance(snapshot["path"], str):
                raise ManifestError(f"snapshot 字段无效：{version_id!r}：{path}")
            warnings = raw.get("warnings")
            if not isinstance(warnings, list) or not all(
                isinstance(item, str) for item in warnings
            ):
                raise ManifestError(f"version warnings 无效：{version_id!r}：{path}")
            locator_support = raw.get("locator_support", [])
            if not isinstance(locator_support, list) or not all(
                isinstance(item, str) for item in locator_support
            ):
                raise ManifestError(f"version locator_support 无效：{version_id!r}：{path}")
            registry.versions[version_id] = SourceVersion(
                version_id=version_id,
                source_id=_required_string(raw, "source_id", version_id, path),
                content_hash=_required_string(raw, "content_hash", version_id, path),
                snapshot=FileSnapshot(
                    path=snapshot["path"],
                    size=_optional_int(snapshot["size"], "size", version_id, path),
                    modified_at_ns=_optional_int(
                        snapshot["modified_at_ns"], "modified_at_ns", version_id, path
                    ),
                    content_hash=_optional_string(
                        snapshot["content_hash"], "content_hash", version_id, path
                    ),
                    media_type=_optional_string(
                        snapshot["media_type"], "media_type", version_id, path
                    ),
                    read_error=_optional_string(
                        snapshot["read_error"], "read_error", version_id, path
                    ),
                ),
                discovered_at_ns=_required_int(raw, "discovered_at_ns", version_id, path),
                warnings=warnings,
                parser=_optional_string(raw.get("parser"), "parser", version_id, path),
                parser_version=_optional_string(
                    raw.get("parser_version"), "parser_version", version_id, path
                ),
                artifact_path=_optional_string(
                    raw.get("artifact_path"), "artifact_path", version_id, path
                ),
                locator_support=locator_support,
            )
    except ManifestError:
        raise
    except (TypeError, ValueError) as exc:
        raise ManifestError(f"manifest 数据类型无效：{path}：{exc}") from exc

    derived_source_number = _derived_next_number("SRC", registry.sources)
    derived_version_number = _derived_next_number("VER", registry.versions)
    if next_ids is None:
        registry.next_source_number = derived_source_number
        registry.next_version_number = derived_version_number
    else:
        registry.next_source_number = max(next_ids["source"], derived_source_number)
        registry.next_version_number = max(next_ids["version"], derived_version_number)

    _validate_references(registry, path)
    return registry


def _validate_references(registry: Registry, path: Path) -> None:
    for source in registry.sources.values():
        if any(version_id not in registry.versions for version_id in source.version_ids):
            raise ManifestError(f"source 引用了不存在的 version：{source.source_id}：{path}")
    for version in registry.versions.values():
        if version.source_id not in registry.sources:
            raise ManifestError(f"version 引用了不存在的 source：{version.version_id}：{path}")


def _valid_counter(value: object) -> bool:
    return isinstance(value, int) and not isinstance(value, bool) and value >= 1


def _derived_next_number(prefix: str, values: dict[str, object]) -> int:
    numbers = []
    for value in values:
        if isinstance(value, str) and value.startswith(f"{prefix}-"):
            suffix = value[len(prefix) + 1 :]
            if suffix.isdigit():
                numbers.append(int(suffix))
    return max(numbers, default=0) + 1


def _required_string(raw: dict, key: str, item_id: str, path: Path) -> str:
    value = raw.get(key)
    if not isinstance(value, str):
        raise ManifestError(f"{key} 必须是字符串：{item_id}：{path}")
    return value


def _required_int(raw: dict, key: str, item_id: str, path: Path) -> int:
    value = raw.get(key)
    if isinstance(value, bool) or not isinstance(value, int):
        raise ManifestError(f"{key} 必须是整数：{item_id}：{path}")
    return value


def _optional_int(value: object, key: str, item_id: str, path: Path) -> int | None:
    if value is None:
        return None
    if isinstance(value, bool) or not isinstance(value, int):
        raise ManifestError(f"{key} 必须是整数或 null：{item_id}：{path}")
    return value


def _optional_string(value: object, key: str, item_id: str, path: Path) -> str | None:
    if value is None:
        return None
    if not isinstance(value, str):
        raise ManifestError(f"{key} 必须是字符串或 null：{item_id}：{path}")
    return value
