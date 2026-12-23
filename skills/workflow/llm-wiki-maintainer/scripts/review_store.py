"""Persistent human review queue for uncertain source and Wiki decisions."""
from __future__ import annotations

import hashlib
import json
from dataclasses import asdict, dataclass
from pathlib import Path

from manifest_store import write_json_atomic
from wiki_compiler import _collect_drafts
from source_reconciliation import Registry


FORMAT_VERSION = 1
QUEUE_PATH = Path("_llm-system") / "review" / "review.json"
STATUSES = frozenset({"open", "accepted", "dismissed", "deferred"})
AUTO_KINDS = frozenset(
    {
        "unparsed",
        "artifact_unreadable",
        "missing_source",
        "parse_warning",
        "possible_duplicate",
        "unreadable_source",
    }
)


class ReviewError(ValueError):
    """The review queue or requested review transition is invalid."""


@dataclass(frozen=True)
class ReviewItem:
    review_id: str
    kind: str
    source_ids: tuple[str, ...]
    version_ids: tuple[str, ...]
    summary: str
    status: str = "open"
    note: str = ""


def queue_path(vault: Path) -> Path:
    return Path(vault).expanduser().resolve() / QUEUE_PATH


def list_review_items(vault: Path) -> list[ReviewItem]:
    path = queue_path(vault)
    if not path.is_file():
        return []
    try:
        payload = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, UnicodeError, json.JSONDecodeError) as exc:
        raise ReviewError(f"无法读取审核队列：{path}：{exc}") from exc
    if not isinstance(payload, dict) or payload.get("format_version") != FORMAT_VERSION:
        raise ReviewError(f"审核队列格式不支持：{path}")
    raw_items = payload.get("items")
    if not isinstance(raw_items, list):
        raise ReviewError(f"审核队列缺少 items：{path}")
    items = [_item_from_payload(item, path) for item in raw_items]
    return sorted(items, key=lambda item: item.review_id)


def refresh_review_queue(vault: Path, registry: Registry) -> list[ReviewItem]:
    vault = Path(vault).expanduser().resolve()
    previous = {item.review_id: item for item in list_review_items(vault)}
    discovered: dict[str, ReviewItem] = {}
    for draft in _collect_drafts(vault, registry):
        for issue in draft.issues:
            kind = _classify_issue(issue)
            item = _make_item(
                kind=kind,
                source_ids=(draft.source.source_id,),
                version_ids=(draft.version.version_id,) if draft.version.version_id else (),
                summary=issue,
            )
            discovered[item.review_id] = _preserve_state(item, previous)

    report_path = vault / "_llm-system" / "logs" / "scan-report.json"
    if report_path.is_file():
        try:
            report = json.loads(report_path.read_text(encoding="utf-8"))
        except (OSError, UnicodeError, json.JSONDecodeError) as exc:
            raise ReviewError(f"无法读取扫描报告：{report_path}：{exc}") from exc
        for event in report.get("events", []) if isinstance(report, dict) else []:
            if not isinstance(event, dict) or not event.get("review_required"):
                continue
            kind = event.get("kind")
            if kind not in {"possible_duplicate", "missing_source", "unreadable_source"}:
                continue
            source_ids = tuple(sorted(str(item) for item in event.get("source_ids", [])))
            if event.get("source_id"):
                source_ids = tuple(sorted({*source_ids, str(event["source_id"])}))
            summary = _event_summary(event)
            item = _make_item(kind, source_ids, (), summary)
            discovered[item.review_id] = _preserve_state(item, previous)

    for item in previous.values():
        if item.review_id not in discovered and item.kind not in AUTO_KINDS:
            discovered[item.review_id] = item
    items = sorted(discovered.values(), key=lambda item: item.review_id)
    _write_queue(vault, items)
    return items


def add_review_item(
    vault: Path,
    *,
    kind: str,
    summary: str,
    source_ids: tuple[str, ...] = (),
    version_ids: tuple[str, ...] = (),
) -> ReviewItem:
    if not kind.strip() or not summary.strip():
        raise ReviewError("审核项需要 kind 和 summary")
    items = {item.review_id: item for item in list_review_items(vault)}
    item = _make_item(kind, tuple(sorted(source_ids)), tuple(sorted(version_ids)), summary)
    item = _preserve_state(item, items)
    items[item.review_id] = item
    _write_queue(vault, sorted(items.values(), key=lambda value: value.review_id))
    return item


def resolve_review_item(vault: Path, review_id: str, status: str, note: str = "") -> ReviewItem:
    if status not in STATUSES:
        raise ReviewError(f"不支持的审核状态：{status}")
    items = {item.review_id: item for item in list_review_items(vault)}
    item = items.get(review_id)
    if item is None:
        raise ReviewError(f"找不到审核项：{review_id}")
    resolved = ReviewItem(
        review_id=item.review_id,
        kind=item.kind,
        source_ids=item.source_ids,
        version_ids=item.version_ids,
        summary=item.summary,
        status=status,
        note=note,
    )
    items[review_id] = resolved
    _write_queue(vault, sorted(items.values(), key=lambda value: value.review_id))
    return resolved


def unresolved_items(items: list[ReviewItem]) -> list[ReviewItem]:
    return [item for item in items if item.status in {"open", "deferred"}]


def _make_item(
    kind: str,
    source_ids: tuple[str, ...],
    version_ids: tuple[str, ...],
    summary: str,
) -> ReviewItem:
    identity = "|".join([kind, *source_ids, *version_ids, summary])
    review_id = "REV-" + hashlib.sha256(identity.encode("utf-8")).hexdigest()[:16]
    return ReviewItem(
        review_id=review_id,
        kind=kind,
        source_ids=source_ids,
        version_ids=version_ids,
        summary=summary,
    )


def _preserve_state(item: ReviewItem, previous: dict[str, ReviewItem]) -> ReviewItem:
    old = previous.get(item.review_id)
    if old is None:
        return item
    return ReviewItem(**{**asdict(item), "status": old.status, "note": old.note})


def _classify_issue(issue: str) -> str:
    if issue.startswith("尚未解析"):
        return "unparsed"
    if issue.startswith("解析产物不可读"):
        return "artifact_unreadable"
    if issue.startswith("原件已无法找到"):
        return "missing_source"
    if issue.startswith("解析警告"):
        return "parse_warning"
    return "manual_review"


def _event_summary(event: dict) -> str:
    kind = event.get("kind", "unknown")
    path = event.get("path") or event.get("old_path") or ""
    if path:
        return f"扫描事件：{kind}：{path}"
    return f"扫描事件：{kind}"


def _item_from_payload(payload: object, path: Path) -> ReviewItem:
    if not isinstance(payload, dict):
        raise ReviewError(f"审核项不是对象：{path}")
    source_ids = payload.get("source_ids", [])
    version_ids = payload.get("version_ids", [])
    if (
        not all(isinstance(payload.get(key), str) and payload.get(key) for key in ("review_id", "kind", "summary"))
        or not isinstance(source_ids, list)
        or not all(isinstance(item, str) for item in source_ids)
        or not isinstance(version_ids, list)
        or not all(isinstance(item, str) for item in version_ids)
        or payload.get("status") not in STATUSES
        or not isinstance(payload.get("note", ""), str)
    ):
        raise ReviewError(f"审核项字段无效：{path}")
    return ReviewItem(
        review_id=payload["review_id"],
        kind=payload["kind"],
        source_ids=tuple(source_ids),
        version_ids=tuple(version_ids),
        summary=payload["summary"],
        status=payload["status"],
        note=payload.get("note", ""),
    )


def _write_queue(vault: Path, items: list[ReviewItem]) -> None:
    write_json_atomic(
        queue_path(vault),
        {"format_version": FORMAT_VERSION, "items": [asdict(item) for item in items]},
    )
