"""Compile rebuildable Wiki drafts for a local vault."""
from __future__ import annotations

import argparse
import sys
from pathlib import Path

from artifact_store import ArtifactError
from manifest_store import ManifestError, load_manifest
from wiki_compiler import compile_wiki


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        description="从来源 manifest 和解析产物生成可重建的 Wiki 草稿。"
    )
    parser.add_argument("--vault", required=True, type=Path, help="本地资料根目录")
    parser.add_argument("--manifest", type=Path, help="manifest 路径")
    return parser


def run_compile(vault: Path, *, manifest: Path | None = None) -> dict:
    vault = Path(vault).expanduser().resolve()
    if not vault.is_dir():
        raise ValueError(f"Vault 不存在或不是目录：{vault}")
    manifest = (
        Path(manifest).expanduser().resolve()
        if manifest is not None
        else vault / "_llm-system" / "registry" / "manifest.json"
    )
    registry = load_manifest(manifest)
    result = compile_wiki(vault, registry)
    return {
        "generated_pages": result.generated_pages,
        "review_items": result.review_items,
        "generated_dir": str(result.generated_dir),
    }


def main(argv: list[str] | None = None) -> int:
    for stream in (sys.stdout, sys.stderr):
        if hasattr(stream, "reconfigure"):
            stream.reconfigure(encoding="utf-8")
    args = build_parser().parse_args(argv)
    try:
        result = run_compile(args.vault, manifest=args.manifest)
    except (ArtifactError, ManifestError, OSError, ValueError) as exc:
        print(f"compile 失败：{exc}", file=sys.stderr)
        return 2
    print(
        f"生成完成：{result['generated_pages']} 个页面，"
        f"{result['review_items']} 个待审核事项 → {result['generated_dir']}"
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
