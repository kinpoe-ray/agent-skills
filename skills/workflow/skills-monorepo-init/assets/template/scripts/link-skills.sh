#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
APPLY=0
SKILL_ONLY=""
VENDOR_ONLY=""
PROJECT_DIR=""
VENDOR_INIT=0
VENDOR_UPDATE=0

while [[ $# -gt 0 ]]; do
  case "$1" in
    --apply) APPLY=1; shift ;;
    --skill) SKILL_ONLY="${2:-}"; shift 2 ;;
    --only) VENDOR_ONLY="${2:-}"; shift 2 ;;
    --project) PROJECT_DIR="${2:-}"; shift 2 ;;
    --vendor-init) VENDOR_INIT=1; shift ;;
    --vendor-update) VENDOR_UPDATE=1; shift ;;
    *) echo "Unknown option: $1" >&2; exit 1 ;;
  esac
done

if [[ "$VENDOR_INIT" -eq 1 || "$VENDOR_UPDATE" -eq 1 ]]; then
  node -e '
    const fs = require("fs");
    const path = require("path");
    const { execFileSync } = require("child_process");
    const root = process.argv[1];
    const isInit = process.argv[2] === "1";
    const isUpdate = process.argv[3] === "1";
    const only = process.argv[4];
    const dir = path.join(root, "config/vendors.d");
    if (!fs.existsSync(dir)) { console.log("No config/vendors.d directory."); process.exit(0); }
    for (const f of fs.readdirSync(dir).sort()) {
      if (!f.endsWith(".json")) continue;
      const v = JSON.parse(fs.readFileSync(path.join(dir, f), "utf8"));
      if (v.status === "self-managed") continue;
      if (only && v.id !== only) continue;
      const dest = path.join(root, v.vendorDir || ("vendor/" + v.id));
      if (isInit && !fs.existsSync(dest)) {
        fs.mkdirSync(path.dirname(dest), { recursive: true });
        console.log("Cloning", v.id, "->", dest);
        execFileSync("git", ["clone", v.url, dest], { stdio: "inherit" });
      } else if (isUpdate && fs.existsSync(dest) && v.status !== "frozen") {
        console.log("Updating", v.id);
        execFileSync("git", ["-C", dest, "pull", "--ff-only"], { stdio: "inherit" });
      }
    }
  ' "$ROOT" "$VENDOR_INIT" "$VENDOR_UPDATE" "$VENDOR_ONLY"
  exit 0
fi

if [[ -n "$PROJECT_DIR" ]]; then
  DEST_ROOTS=("$PROJECT_DIR/.claude/skills" "$PROJECT_DIR/.agents/skills")
else
  DEST_ROOTS=("$HOME/.claude/skills" "$HOME/.agents/skills")
fi

PLAN=$(node -e '
  const fs = require("fs");
  const path = require("path");
  const root = process.argv[1];
  const skillOnly = process.argv[2];
  const vendorOnly = process.argv[3];
  const projectDir = process.argv[4];

  const manifest = JSON.parse(fs.readFileSync(path.join(root, "config/skills-manifest.json"), "utf8"));
  const items = [];

  if (projectDir) {
    const projCfg = JSON.parse(fs.readFileSync(path.join(projectDir, ".skills.json"), "utf8"));
    for (const id of projCfg.skills || []) {
      const s = (manifest.skills || []).find((x) => x.id === id);
      if (!s) { console.error("Unknown skill in .skills.json: " + id); process.exit(1); }
      items.push({ id: s.id, src: path.join(root, s.path) });
    }
  } else {
    const profilePath = path.join(root, manifest.deviceProfile?.path || "config/device-profile.local.json");
    if (!fs.existsSync(profilePath)) { console.error("Missing " + profilePath); process.exit(1); }
    const profile = JSON.parse(fs.readFileSync(profilePath, "utf8"));

    if (!vendorOnly) {
      for (const s of manifest.skills || []) {
        if (skillOnly && s.id !== skillOnly) continue;
        if (!skillOnly && s.scope === "project") continue;
        const envOk = !s.installOn || s.installOn.includes(profile.environment);
        const platOk = !s.platforms || s.platforms.includes(profile.platform);
        if (envOk && platOk) items.push({ id: s.id, src: path.join(root, s.path) });
      }
      if (skillOnly && items.length === 0) {
        console.error("Skill not eligible or not found: " + skillOnly); process.exit(1);
      }
    }

    if (!skillOnly && profile.vendorSkills) {
      const overrides = new Map();
      const ovPath = path.join(root, "vendor-override.conf");
      if (fs.existsSync(ovPath)) {
        for (const line of fs.readFileSync(ovPath, "utf8").split(/\r?\n/)) {
          const clean = line.replace(/#.*$/, "").trim();
          if (!clean) continue;
          const parts = clean.split(/\s+/);
          overrides.set(parts[0], parts.slice(1));
        }
      }
      const vendorsDir = path.join(root, "config/vendors.d");
      if (fs.existsSync(vendorsDir)) {
        for (const f of fs.readdirSync(vendorsDir).sort()) {
          if (!f.endsWith(".json")) continue;
          const v = JSON.parse(fs.readFileSync(path.join(vendorsDir, f), "utf8"));
          if (vendorOnly && v.id !== vendorOnly) continue;
          if (v.status === "self-managed" || v.status === "hold") continue;
          if (overrides.has(v.id) && overrides.get(v.id).length === 0) continue;
          const envOk = !v.installOn || v.installOn.includes(profile.environment);
          const platOk = !v.platforms || v.platforms.includes(profile.platform);
          if (!envOk || !platOk) continue;
          const vDir = path.join(root, v.vendorDir || ("vendor/" + v.id));
          if (!fs.existsSync(vDir)) { console.error("Missing vendor checkout: " + vDir); process.exit(1); }
          const allow = overrides.get(v.id);
          const scanRoot = fs.existsSync(path.join(vDir, "skills")) ? path.join(vDir, "skills") : vDir;
          for (const entry of fs.readdirSync(scanRoot, { withFileTypes: true })) {
            if (!entry.isDirectory()) continue;
            if (allow && !allow.includes(entry.name)) continue;
            const candidate = path.join(scanRoot, entry.name);
            if (fs.existsSync(path.join(candidate, "SKILL.md"))) {
              items.push({ id: entry.name, src: candidate });
            }
          }
        }
      }
    }
  }
  for (const it of items) console.log(it.id + "\t" + it.src);
' "$ROOT" "$SKILL_ONLY" "$VENDOR_ONLY" "$PROJECT_DIR")

echo "Mode: $([[ "$APPLY" -eq 1 ]] && echo APPLY || echo PREVIEW)"
for DEST in "${DEST_ROOTS[@]}"; do
  echo "Target: $DEST"
  [[ "$APPLY" -eq 1 ]] && mkdir -p "$DEST"
  while IFS=$'\t' read -r ID SRC; do
    [[ -z "${ID:-}" ]] && continue
    TARGET="$DEST/$ID"
    if [[ -e "$TARGET" && ! -L "$TARGET" ]]; then
      echo "  [SKIP-EXTERNAL] $ID (non-symlink directory preserved)"
      continue
    fi
    if [[ -L "$TARGET" && "$(readlink "$TARGET")" == "$SRC" ]]; then
      continue
    fi
    echo "  [LINK] $ID -> $SRC"
    if [[ "$APPLY" -eq 1 ]]; then
      ln -sfn "$SRC" "$TARGET"
    fi
  done <<< "$PLAN"
done
