"""Read-only source scanning and reconciliation for a local LLM Wiki."""
from __future__ import annotations

import copy
import hashlib
import mimetypes
import os
from dataclasses import dataclass, field
from pathlib import Path
from typing import Callable, Iterable


DEFAULT_EXCLUDED_DIRS = frozenset({"_llm-system", "_llm-wiki"})


@dataclass(frozen=True)
class FileSnapshot:
    """The observable state of one file during a scan."""

    path: str
    size: int | None
    modified_at_ns: int | None
    content_hash: str | None
    media_type: str | None
    read_error: str | None = None

    @property
    def readable(self) -> bool:
        return self.read_error is None and self.content_hash is not None


@dataclass
class SourceVersion:
    version_id: str
    source_id: str
    content_hash: str
    snapshot: FileSnapshot
    discovered_at_ns: int
    warnings: list[str] = field(default_factory=list)
    parser: str | None = None
    parser_version: str | None = None
    artifact_path: str | None = None
    locator_support: list[str] = field(default_factory=list)


@dataclass
class SourceRecord:
    source_id: str
    current_paths: list[str] = field(default_factory=list)
    version_ids: list[str] = field(default_factory=list)
    status: str = "active"


@dataclass(frozen=True)
class ReconciliationEvent:
    kind: str
    source_id: str | None = None
    source_ids: tuple[str, ...] = ()
    version_id: str | None = None
    old_path: str | None = None
    new_path: str | None = None
    path: str | None = None
    error: str | None = None
    review_required: bool = False


@dataclass
class Registry:
    sources: dict[str, SourceRecord] = field(default_factory=dict)
    versions: dict[str, SourceVersion] = field(default_factory=dict)
    next_source_number: int = 1
    next_version_number: int = 1

    @classmethod
    def empty(cls) -> "Registry":
        return cls()

    def copy(self) -> "Registry":
        return copy.deepcopy(self)


@dataclass
class ReconciliationResult:
    registry: Registry
    events: list[ReconciliationEvent] = field(default_factory=list)


def scan_directory(
    root: Path,
    *,
    read_bytes: Callable[[Path], bytes] = Path.read_bytes,
    excluded_dirs: Iterable[str] = DEFAULT_EXCLUDED_DIRS,
    excluded_paths: Iterable[Path] = (),
) -> list[FileSnapshot]:
    """Return file snapshots without writing anywhere under ``root``.

    A file that disappears or is temporarily locked between directory listing and
    reading is returned as an unreadable snapshot so reconciliation can preserve
    the last known source instead of treating the file as deleted.
    """

    root = Path(root).expanduser().resolve()
    if not root.is_dir():
        raise ValueError(f"扫描根目录不存在或不是目录：{root}")

    excluded = set(excluded_dirs)
    excluded_files = {
        Path(path).expanduser().resolve()
        for path in excluded_paths
    }
    snapshots: list[FileSnapshot] = []
    for current, directories, filenames in os.walk(root, topdown=True, followlinks=False):
        directories[:] = sorted(
            name
            for name in directories
            if name not in excluded and not (Path(current) / name).is_symlink()
        )
        for filename in sorted(filenames):
            path = Path(current) / filename
            if path.is_symlink() or path.resolve() in excluded_files:
                continue
            relative_path = path.relative_to(root).as_posix()
            media_type = mimetypes.guess_type(path.name)[0]
            try:
                stat = path.stat()
                size = stat.st_size
                modified_at_ns = stat.st_mtime_ns
            except OSError as exc:
                snapshots.append(
                    FileSnapshot(
                        path=relative_path,
                        size=None,
                        modified_at_ns=None,
                        content_hash=None,
                        media_type=media_type,
                        read_error=_error_text(exc),
                    )
                )
                continue

            try:
                content = read_bytes(path)
            except OSError as exc:
                snapshots.append(
                    FileSnapshot(
                        path=relative_path,
                        size=size,
                        modified_at_ns=modified_at_ns,
                        content_hash=None,
                        media_type=media_type,
                        read_error=_error_text(exc),
                    )
                )
                continue

            snapshots.append(
                FileSnapshot(
                    path=relative_path,
                    size=size,
                    modified_at_ns=modified_at_ns,
                    content_hash=hashlib.sha256(content).hexdigest(),
                    media_type=media_type,
                )
            )

    return snapshots


def reconcile(
    snapshots: Iterable[FileSnapshot], previous: Registry
) -> ReconciliationResult:
    """Reconcile a scan with a previous registry without mutating it."""

    registry = previous.copy()
    events: list[ReconciliationEvent] = []
    snapshots = sorted(snapshots, key=lambda item: item.path)
    current_paths = {snapshot.path for snapshot in snapshots}
    previous_sources = copy.deepcopy(previous.sources)
    old_paths_by_source = {
        source_id: set(source.current_paths)
        for source_id, source in previous_sources.items()
    }
    previous_source_by_path = {
        path: source_id
        for source_id, source in previous_sources.items()
        for path in source.current_paths
    }
    assigned_paths: dict[str, list[str]] = {}
    unreadable_source_ids: set[str] = set()
    current_sources_by_hash: dict[str, list[str]] = {}

    for snapshot in snapshots:
        previous_source_id = previous_source_by_path.get(snapshot.path)
        if not snapshot.readable:
            if previous_source_id is not None:
                assigned_paths.setdefault(previous_source_id, []).append(snapshot.path)
                unreadable_source_ids.add(previous_source_id)
                events.append(
                    ReconciliationEvent(
                        kind="unreadable_source",
                        source_id=previous_source_id,
                        path=snapshot.path,
                        error=snapshot.read_error,
                        review_required=True,
                    )
                )
            else:
                events.append(
                    ReconciliationEvent(
                        kind="unreadable_source",
                        path=snapshot.path,
                        error=snapshot.read_error,
                        review_required=True,
                    )
                )
            continue

        if previous_source_id is not None:
            source = registry.sources[previous_source_id]
            assigned_paths.setdefault(previous_source_id, []).append(snapshot.path)
            latest = _latest_version(registry, source)
            if latest is not None and latest.content_hash == snapshot.content_hash:
                source.status = "active"
                current_sources_by_hash.setdefault(snapshot.content_hash, []).append(
                    source.source_id
                )
                continue
            version = _new_version(registry, source, snapshot)
            source.status = "active"
            current_sources_by_hash.setdefault(snapshot.content_hash, []).append(
                source.source_id
            )
            events.append(
                ReconciliationEvent(
                    kind="new_version",
                    source_id=source.source_id,
                    version_id=version.version_id,
                    path=snapshot.path,
                )
            )
            continue

        candidates = _matching_sources(previous, snapshot)
        movable = [
            source
            for source in candidates
            if not (old_paths_by_source[source.source_id] & current_paths)
        ]
        if len(movable) == 1:
            source = movable[0]
            old_path = sorted(old_paths_by_source[source.source_id])[0]
            assigned_paths.setdefault(source.source_id, []).append(snapshot.path)
            source.current_paths = [snapshot.path]
            source.status = "active"
            current_sources_by_hash.setdefault(snapshot.content_hash, []).append(
                source.source_id
            )
            events.append(
                ReconciliationEvent(
                    kind="moved_source",
                    source_id=source.source_id,
                    old_path=old_path,
                    new_path=snapshot.path,
                )
            )
            continue

        source = _new_source(registry, snapshot)
        assigned_paths.setdefault(source.source_id, []).append(snapshot.path)
        events.append(
            ReconciliationEvent(kind="new_source", source_id=source.source_id)
        )
        duplicate_candidates = {
            candidate.source_id for candidate in candidates
        }
        duplicate_candidates.update(
            current_sources_by_hash.get(snapshot.content_hash, ())
        )
        current_sources_by_hash.setdefault(snapshot.content_hash, []).append(
            source.source_id
        )
        if duplicate_candidates:
            candidate_ids = tuple(sorted(duplicate_candidates | {source.source_id}))
            events.append(
                ReconciliationEvent(
                    kind="possible_duplicate",
                    source_ids=candidate_ids,
                    path=snapshot.path,
                    review_required=True,
                )
            )

    for source_id, source in registry.sources.items():
        if source_id in assigned_paths:
            source.current_paths = sorted(set(assigned_paths[source_id]))
            source.status = "active"
            continue
        if source_id in unreadable_source_ids:
            source.status = "active"
            continue
        if source_id in previous_sources and previous_sources[source_id].status != "missing":
            source.status = "missing"
            old_path = sorted(old_paths_by_source[source_id])[0] if old_paths_by_source[source_id] else None
            events.append(
                ReconciliationEvent(
                    kind="missing_source",
                    source_id=source_id,
                    old_path=old_path,
                    review_required=True,
                )
            )

    return ReconciliationResult(registry=registry, events=events)


def _matching_sources(registry: Registry, snapshot: FileSnapshot) -> list[SourceRecord]:
    return [
        source
        for source in registry.sources.values()
        if source.status != "archived"
        and (latest := _latest_version(registry, source)) is not None
        and latest.content_hash == snapshot.content_hash
    ]


def _latest_version(registry: Registry, source: SourceRecord) -> SourceVersion | None:
    if not source.version_ids:
        return None
    return registry.versions[source.version_ids[-1]]


def _new_source(registry: Registry, snapshot: FileSnapshot) -> SourceRecord:
    source_id = _allocate_id(registry, "SRC")
    version_id = _allocate_id(registry, "VER")
    source = SourceRecord(source_id=source_id, current_paths=[snapshot.path])
    version = SourceVersion(
        version_id=version_id,
        source_id=source_id,
        content_hash=snapshot.content_hash or "",
        snapshot=snapshot,
        discovered_at_ns=snapshot.modified_at_ns or 0,
    )
    source.version_ids.append(version_id)
    registry.sources[source_id] = source
    registry.versions[version_id] = version
    return source


def _new_version(
    registry: Registry, source: SourceRecord, snapshot: FileSnapshot
) -> SourceVersion:
    version_id = _allocate_id(registry, "VER")
    version = SourceVersion(
        version_id=version_id,
        source_id=source.source_id,
        content_hash=snapshot.content_hash or "",
        snapshot=snapshot,
        discovered_at_ns=snapshot.modified_at_ns or 0,
    )
    source.version_ids.append(version_id)
    registry.versions[version_id] = version
    return version


def _allocate_id(registry: Registry, prefix: str) -> str:
    if prefix == "SRC":
        number = registry.next_source_number
        values = registry.sources
    elif prefix == "VER":
        number = registry.next_version_number
        values = registry.versions
    else:
        raise ValueError(f"未知 ID 前缀：{prefix}")

    candidate = f"{prefix}-{number:06d}"
    while candidate in values:
        number += 1
        candidate = f"{prefix}-{number:06d}"
    if prefix == "SRC":
        registry.next_source_number = number + 1
    else:
        registry.next_version_number = number + 1
    return candidate


def _error_text(error: OSError) -> str:
    return f"{type(error).__name__}: {error}"
