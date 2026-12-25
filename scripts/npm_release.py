#!/usr/bin/env python3
"""Aloka Lynx 前端与工具链 11 个 NPM 包的统一校验、状态检查与幂等发布脚本。"""

import argparse
import json
import os
from pathlib import Path
import subprocess
import sys
import time
import urllib.error
import urllib.parse
import urllib.request


ROOT = Path(__file__).resolve().parents[1]

PACKAGE_DIRS = (
    "packages/lynx-bridge",
    "packages/lynx-web-standards",
    "packages/lynx-capabilities",
    "packages/lynx-canvas",
    "packages/lynx-map",
    "packages/lynx-ui",
    "packages/lynx-testing",
    "packages/lynx-doctor",
    "packages/lynx-skills",
    "packages/lynx-mcp",
    "packages/create-aloka-lynx",
)

FORBIDDEN_PACK_PATTERNS = (
    "local.properties",
    ".env",
    ".jks",
    ".keystore",
    ".p12",
    ".mobileprovision",
)


def native_version():
    data = json.loads((ROOT / "native-release.json").read_text(encoding="utf-8"))
    return data.get("npmVersion", data["version"])


def load_packages():
    items = []
    for rel in PACKAGE_DIRS:
        pkg_dir = ROOT / rel
        pkg_json = pkg_dir / "package.json"
        meta = json.loads(pkg_json.read_text(encoding="utf-8"))
        items.append((rel, pkg_dir, meta))
    return items


def collect_entry_paths(meta):
    paths = []
    for key in ("main", "module", "types"):
        value = meta.get(key)
        if isinstance(value, str):
            paths.append(value)
    bin_field = meta.get("bin")
    if isinstance(bin_field, str):
        paths.append(bin_field)
    elif isinstance(bin_field, dict):
        paths.extend(v for v in bin_field.values() if isinstance(v, str))
    exports = meta.get("exports")
    if isinstance(exports, dict):
        for target in exports.values():
            if isinstance(target, str):
                paths.append(target)
            elif isinstance(target, dict):
                paths.extend(v for v in target.values() if isinstance(v, str))
    return sorted(set(paths))


def check_packages():
    expected_version = native_version()
    for rel, pkg_dir, meta in load_packages():
        name = meta["name"]
        version = meta["version"]
        if version != expected_version:
            raise ValueError(f"{rel}: version={version} 与 native-release.json ({expected_version}) 不一致")
        if meta.get("publishConfig", {}).get("access") != "public":
            raise ValueError(f"{rel}: 必须声明 publishConfig.access = 'public'")
        readme_path = pkg_dir / "README.md"
        if not readme_path.is_file() or readme_path.stat().st_size < 200:
            raise ValueError(f"{rel}: 缺少有效的 README.md（至少 200 字节），防止 npmjs.com 首页无文档")
        for entry in collect_entry_paths(meta):
            target = pkg_dir / entry
            if not target.is_file():
                raise ValueError(f"{rel}: 缺少已声明入口文件 {entry}（请先执行 build）")
        raw = subprocess.check_output(
            ["npm", "pack", "--dry-run", "--json"],
            cwd=pkg_dir,
            text=True,
        )
        # 跳过 prepack 在 stdout 中打印的额外日志，仅解析末尾 JSON 数组
        json_start = raw.rfind("\n[")
        payload = json.loads(raw[json_start + 1:] if json_start >= 0 else raw)
        files = [entry["path"] for entry in payload[0].get("files", [])]
        if not files:
            raise ValueError(f"{rel}: npm pack 产物为空")
        if "README.md" not in files:
            raise ValueError(f"{rel}: npm pack 未包含 README.md")
        for packed in files:
            lower = packed.lower()
            if any(pat in lower for pat in FORBIDDEN_PACK_PATTERNS):
                raise ValueError(f"{rel}: npm pack 包含禁止文件 {packed}")
        print(f"PASS {name}@{version}: {len(files)} files")


def registry_version_exists(name, version, registry="https://registry.npmjs.org"):
    encoded = urllib.parse.quote(name, safe="")
    url = f"{registry.rstrip('/')}/{encoded}/{version}"
    req = urllib.request.Request(url, headers={"Accept": "application/json", "User-Agent": "aloka-lynx-npm-release/1.2.0"})
    try:
        with urllib.request.urlopen(req, timeout=20) as resp:
            return resp.status == 200
    except urllib.error.HTTPError as error:
        if error.code == 404:
            return False
        raise ValueError(f"查询 {name}@{version} 失败（HTTP {error.code}）") from None


def status(registry="https://registry.npmjs.org", require_complete=False):
    max_attempts = 24 if require_complete else 1
    published = []
    pending = []
    for _, _, meta in load_packages():
        name, version = meta["name"], meta["version"]
        found = False
        for attempt in range(max_attempts):
            if registry_version_exists(name, version, registry=registry):
                found = True
                break
            if attempt + 1 < max_attempts:
                time.sleep(5)
        if found:
            published.append(f"{name}@{version}")
        else:
            pending.append(f"{name}@{version}")
    report = {"registry": registry, "published": published, "pending": pending}
    print(json.dumps(report, ensure_ascii=False, indent=2))
    if require_complete and pending:
        raise ValueError(f"仍有未在 {registry} 生效的包：{', '.join(pending)}")


def publish(registry="https://registry.npmjs.org", dry_run=False):
    check_packages()
    use_provenance = os.environ.get("GITHUB_ACTIONS") == "true" and registry.rstrip("/") == "https://registry.npmjs.org"
    for rel, pkg_dir, meta in load_packages():
        name, version = meta["name"], meta["version"]
        if registry_version_exists(name, version, registry=registry):
            print(f"SKIP {name}@{version}（已发布于 {registry}）")
            continue
        cmd = ["npm", "publish", "--access", "public", "--registry", registry]
        if use_provenance:
            cmd.append("--provenance")
        if dry_run:
            cmd.append("--dry-run")
        print(f"PUBLISH {name}@{version} ({rel}) -> {' '.join(cmd)}")
        subprocess.run(cmd, cwd=pkg_dir, check=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    sub = parser.add_subparsers(dest="command", required=True)
    sub.add_parser("check")
    st = sub.add_parser("status")
    st.add_argument("--registry", default="https://registry.npmjs.org")
    st.add_argument("--require-complete", action="store_true")
    pub = sub.add_parser("publish")
    pub.add_argument("--registry", default="https://registry.npmjs.org")
    pub.add_argument("--dry-run", action="store_true")
    args = parser.parse_args()
    if args.command == "check":
        check_packages()
    elif args.command == "status":
        status(registry=args.registry, require_complete=args.require_complete)
    else:
        publish(registry=args.registry, dry_run=args.dry_run)


if __name__ == "__main__":
    try:
        main()
    except (ValueError, OSError, KeyError, subprocess.CalledProcessError, urllib.error.URLError) as error:
        print(f"NPM 发布校验/执行失败：{error}", file=sys.stderr)
        sys.exit(1)
