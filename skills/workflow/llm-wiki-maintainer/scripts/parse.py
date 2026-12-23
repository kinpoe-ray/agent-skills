"""Parse one scanned source version and persist its provenance-bearing artifact."""
from __future__ import annotations

import argparse
import subprocess
import sys
from pathlib import Path

from artifact_store import ArtifactError, write_artifact
from manifest_store import ManifestError, load_manifest, write_manifest
from parser_adapters import ParseError, ParseRequest, default_registry


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        description="解析 manifest 中的一份来源版本，并保存到 _llm-system/artifacts。"
    )
    parser.add_argument("--vault", required=True, type=Path, help="本地资料根目录")
    parser.add_argument("--source-id", required=True, help="manifest 中的稳定来源 ID")
    parser.add_argument("--version-id", help="要解析的版本 ID，默认使用当前版本")
    parser.add_argument("--manifest", type=Path, help="manifest 路径")
    parser.add_argument("--original", help="读者可访问的本版原件引用")
    parser.add_argument("--extract-script", type=Path, help="Firecrawl Local Docs 的 extract.py")
    parser.add_argument("--ocr", action="store_true", help="扫描 PDF 时启用本地 OCR")
    return parser


def run_parse(
    vault: Path,
    source_id: str,
    *,
    manifest: Path | None = None,
    version_id: str | None = None,
    original: str | None = None,
    extract_script: Path | None = None,
    ocr: bool = False,
) -> dict:
    vault = Path(vault).expanduser().resolve()
    manifest = (
        Path(manifest).expanduser().resolve()
        if manifest is not None
        else vault / "_llm-system" / "registry" / "manifest.json"
    )
    if not vault.is_dir():
        raise ValueError(f"Vault 不存在或不是目录：{vault}")
    registry = load_manifest(manifest)
    source = registry.sources.get(source_id)
    if source is None:
        raise ValueError(f"manifest 中不存在来源：{source_id}")
    selected_version_id = version_id or (source.version_ids[-1] if source.version_ids else None)
    if selected_version_id is None or selected_version_id not in source.version_ids:
        raise ValueError(f"来源没有这个版本：{source_id} / {selected_version_id}")
    version = registry.versions[selected_version_id]
    if source.status == "missing" or not source.current_paths:
        raise ValueError(f"来源当前不可访问：{source_id}")

    source_path = (vault / source.current_paths[0]).resolve()
    if not source_path.is_relative_to(vault) or not source_path.is_file():
        raise ValueError(f"来源文件不存在，请先运行 scan：{source.current_paths[0]}")
    result = default_registry(extract_script).parse(
        ParseRequest(
            source_path=source_path,
            source_version=version,
            original=original,
            ocr=ocr,
        )
    )
    artifact = write_artifact(vault, result)
    version.parser = result.parser
    version.parser_version = result.parser_version
    version.artifact_path = artifact.manifest_path.relative_to(vault).as_posix()
    version.locator_support = list(result.locator_support)
    version.warnings = list(result.warnings)
    write_manifest(manifest, registry)
    return {
        "source_id": result.source_id,
        "version_id": result.version_id,
        "parser": result.parser,
        "artifact_path": version.artifact_path,
        "warnings": list(result.warnings),
    }


def main(argv: list[str] | None = None) -> int:
    for stream in (sys.stdout, sys.stderr):
        if hasattr(stream, "reconfigure"):
            stream.reconfigure(encoding="utf-8")
    args = build_parser().parse_args(argv)
    try:
        result = run_parse(
            args.vault,
            args.source_id,
            manifest=args.manifest,
            version_id=args.version_id,
            original=args.original,
            extract_script=args.extract_script,
            ocr=args.ocr,
        )
    except (
        ArtifactError,
        ManifestError,
        OSError,
        ParseError,
        ValueError,
        subprocess.SubprocessError,
    ) as exc:
        print(f"parse 失败：{exc}", file=sys.stderr)
        return 2
    print(f"解析完成：{result['source_id']} / {result['version_id']} → {result['artifact_path']}")
    if result["warnings"]:
        print(f"解析警告：{len(result['warnings'])} 条", file=sys.stderr)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
