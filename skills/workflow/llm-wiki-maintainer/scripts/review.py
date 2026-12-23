"""Refresh and manage the local human review queue."""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

from manifest_store import ManifestError, load_manifest
from review_store import (
    ReviewError,
    add_review_item,
    list_review_items,
    refresh_review_queue,
    resolve_review_item,
)


def _parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(description="管理 LLM Wiki 的人工审核队列。")
    commands = parser.add_subparsers(dest="command", required=True)
    for name in ("refresh", "list"):
        command = commands.add_parser(name)
        command.add_argument("--vault", required=True, type=Path)
    resolve = commands.add_parser("resolve")
    resolve.add_argument("--vault", required=True, type=Path)
    resolve.add_argument("--review-id", required=True)
    resolve.add_argument("--status", required=True, choices=("accepted", "dismissed", "deferred", "open"))
    resolve.add_argument("--note", default="")
    add = commands.add_parser("add")
    add.add_argument("--vault", required=True, type=Path)
    add.add_argument("--kind", required=True)
    add.add_argument("--summary", required=True)
    add.add_argument("--source-id", action="append", default=[])
    add.add_argument("--version-id", action="append", default=[])
    return parser


def main(argv: list[str] | None = None) -> int:
    for stream in (sys.stdout, sys.stderr):
        if hasattr(stream, "reconfigure"):
            stream.reconfigure(encoding="utf-8")
    args = _parser().parse_args(argv)
    try:
        if args.command == "refresh":
            manifest = args.vault.expanduser().resolve() / "_llm-system" / "registry" / "manifest.json"
            items = refresh_review_queue(args.vault, load_manifest(manifest))
        elif args.command == "list":
            items = list_review_items(args.vault)
        elif args.command == "resolve":
            item = resolve_review_item(args.vault, args.review_id, args.status, args.note)
            items = [item]
        else:
            item = add_review_item(
                args.vault,
                kind=args.kind,
                summary=args.summary,
                source_ids=tuple(args.source_id),
                version_ids=tuple(args.version_id),
            )
            items = [item]
    except (ManifestError, OSError, ReviewError, ValueError) as exc:
        print(f"review 失败：{exc}", file=sys.stderr)
        return 2
    print(json.dumps([item.__dict__ for item in items], ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
