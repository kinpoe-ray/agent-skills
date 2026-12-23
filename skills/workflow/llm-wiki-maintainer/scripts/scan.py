"""Scan a local source directory and persist its reconciliation manifest."""
from __future__ import annotations

import argparse
import sys
from dataclasses import asdict
from pathlib import Path

from manifest_store import ManifestError, load_manifest, write_json_atomic, write_manifest
from source_reconciliation import DEFAULT_EXCLUDED_DIRS, reconcile, scan_directory


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        description="只读扫描本地资料目录，并更新来源 manifest。"
    )
    parser.add_argument("--vault", required=True, type=Path, help="要扫描的本地资料根目录")
    parser.add_argument(
        "--manifest",
        type=Path,
        help="manifest 输出路径，默认是 <vault>/_llm-system/registry/manifest.json",
    )
    parser.add_argument(
        "--report",
        type=Path,
        help="扫描报告路径，默认是 <vault>/_llm-system/logs/scan-report.json",
    )
    parser.add_argument(
        "--exclude-dir",
        action="append",
        default=[],
        help="额外排除的目录名，可重复指定",
    )
    return parser


def run_scan(vault: Path, manifest: Path, report: Path, excluded_dirs: set[str]) -> dict:
    vault = vault.expanduser().resolve()
    manifest = manifest.expanduser().resolve()
    report = report.expanduser().resolve()
    if not vault.is_dir():
        raise ValueError(f"扫描根目录不存在或不是目录：{vault}")
    if vault == manifest or vault == report:
        raise ValueError("manifest 和 report 必须是文件路径，不能等于扫描根目录")

    previous = load_manifest(manifest)
    excluded_paths = {manifest, report}
    snapshots = scan_directory(
        vault,
        excluded_dirs=DEFAULT_EXCLUDED_DIRS | excluded_dirs,
        excluded_paths=excluded_paths,
    )
    result = reconcile(snapshots, previous)
    write_manifest(manifest, result.registry)
    report_payload = {
        "format_version": 1,
        "vault": str(vault),
        "manifest": str(manifest),
        "scanned_files": len(snapshots),
        "read_errors": sum(not snapshot.readable for snapshot in snapshots),
        "events": [asdict(event) for event in result.events],
    }
    write_json_atomic(report, report_payload)
    return report_payload


def main(argv: list[str] | None = None) -> int:
    for stream in (sys.stdout, sys.stderr):
        if hasattr(stream, "reconfigure"):
            stream.reconfigure(encoding="utf-8")
    args = build_parser().parse_args(argv)
    vault = args.vault.expanduser().resolve()
    manifest = (
        args.manifest
        or vault / "_llm-system" / "registry" / "manifest.json"
    )
    report = args.report or vault / "_llm-system" / "logs" / "scan-report.json"
    try:
        payload = run_scan(vault, manifest, report, set(args.exclude_dir))
    except (ManifestError, OSError, ValueError) as exc:
        print(f"scan 失败：{exc}", file=sys.stderr)
        return 2
    print(
        f"扫描完成：{payload['scanned_files']} 个文件，"
        f"{len(payload['events'])} 个事件，"
        f"{payload['read_errors']} 个读取警告"
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
