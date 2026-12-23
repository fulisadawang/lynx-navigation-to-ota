#!/usr/bin/env python3
"""Aloka Lynx iOS 预编译 XCFramework 构建与校验脚本。

支持：
1. `--dry-run`：不调用 xcodebuild，校验仓库输入并输出完整构建矩阵、命令计划与 SwiftPM 目标映射。
2. 完整构建：在 macOS + Xcode 环境下产出 `dist/native/ios/xcframeworks/*.xcframework.zip`
   与包含 SwiftPM `checksum` 及 `.binaryTarget(...)` 片段的 `xcframework-manifest.json`。
3. `--verify-manifest`：校验已有 `xcframework-manifest.json` 与本地 `*.xcframework.zip` 完整性与 SHA-256。
"""

from __future__ import annotations

import argparse
from dataclasses import dataclass
import hashlib
import json
from pathlib import Path, PurePosixPath
import shutil
import subprocess
import sys
import tempfile
import zipfile


ROOT = Path(__file__).resolve().parents[1]
DEFAULT_OUTPUT = ROOT / "dist/native/ios/xcframeworks"
DEFAULT_WORKSPACE = ROOT / "ios/LynxShell.xcworkspace"


@dataclass(frozen=True)
class TargetSpec:
    name: str
    swift_target: str
    kind: str  # "source_pod" | "prebuilt_xcframework"
    source_path: str
    scheme: str | None
    configuration: str
    slices: tuple[str, ...]
    optional: bool
    debug_only: bool
    description: str


SOURCE_TARGETS: tuple[TargetSpec, ...] = (
    TargetSpec(
        name="LynxShellKit",
        swift_target="AlokaLynxShellKit",
        kind="source_pod",
        source_path="ios/LynxShellKit.podspec",
        scheme="LynxShellKit",
        configuration="Release",
        slices=("ios-arm64", "ios-arm64_x86_64-simulator"),
        optional=False,
        debug_only=False,
        description="Aloka Lynx iOS Core Shell / Router / Container / OTA 模块",
    ),
    TargetSpec(
        name="LynxCapacitorKit",
        swift_target="AlokaLynxCapacitorKit",
        kind="source_pod",
        source_path="ios/LynxCapacitorKit.podspec",
        scheme="LynxCapacitorKit",
        configuration="Release",
        slices=("ios-arm64", "ios-arm64_x86_64-simulator"),
        optional=False,
        debug_only=False,
        description="Aloka Lynx iOS 原生能力桥接模块",
    ),
    TargetSpec(
        name="LynxMapKit",
        swift_target="AlokaLynxMapKit",
        kind="source_pod",
        source_path="ios/LynxMapKit/LynxMapKit.podspec",
        scheme="LynxMapKit",
        configuration="Release",
        slices=("ios-arm64", "ios-arm64_x86_64-simulator"),
        optional=True,
        debug_only=False,
        description="Aloka Lynx iOS 高德地图扩展模块（按需引入）",
    ),
    TargetSpec(
        name="LynxShellDebugKit",
        swift_target="AlokaLynxShellDebugKit",
        kind="source_pod",
        source_path="ios/LynxShellDebugKit.podspec",
        scheme="LynxShellDebugKit",
        configuration="Debug",
        slices=("ios-arm64", "ios-arm64_x86_64-simulator"),
        optional=True,
        debug_only=True,
        description="Aloka Lynx iOS Debug 调试面板与 Doctor Tab（仅 Debug 使用）",
    ),
)

PREBUILT_ANGLE_TARGETS: tuple[TargetSpec, ...] = (
    TargetSpec(
        name="libEGL",
        swift_target="AlokaLynxANGLEEGL",
        kind="prebuilt_xcframework",
        source_path="ios/Frameworks/libEGL.xcframework",
        scheme=None,
        configuration="Release",
        slices=("ios-arm64", "ios-arm64_x86_64-simulator"),
        optional=True,
        debug_only=False,
        description="ANGLE Metal EGL 预编译 XCFramework（仅 WebGL subspec 需要）",
    ),
    TargetSpec(
        name="libGLESv2",
        swift_target="AlokaLynxANGLEGLESv2",
        kind="prebuilt_xcframework",
        source_path="ios/Frameworks/libGLESv2.xcframework",
        scheme=None,
        configuration="Release",
        slices=("ios-arm64", "ios-arm64_x86_64-simulator"),
        optional=True,
        debug_only=False,
        description="ANGLE Metal GLESv2 预编译 XCFramework（仅 WebGL subspec 需要）",
    ),
)


def load_release_config() -> dict:
    return json.loads((ROOT / "native-release.json").read_text(encoding="utf-8"))


def sha256_file(path: Path) -> str:
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def select_targets(raw: str, include_angle: bool) -> list[TargetSpec]:
    all_targets = list(SOURCE_TARGETS) + (list(PREBUILT_ANGLE_TARGETS) if include_angle else [])
    if raw.strip().lower() == "all":
        return all_targets
    by_name = {target.name: target for target in SOURCE_TARGETS + PREBUILT_ANGLE_TARGETS}
    requested = [item.strip() for item in raw.split(",") if item.strip()]
    if not requested:
        raise ValueError("--targets 不能为空")
    invalid = [name for name in requested if name not in by_name]
    if invalid:
        raise ValueError(f"未知 target：{', '.join(invalid)}（可选：{', '.join(by_name)}）")
    selected = [by_name[name] for name in requested]
    if include_angle:
        for angle in PREBUILT_ANGLE_TARGETS:
            if angle not in selected:
                selected.append(angle)
    return selected


def build_commands(target: TargetSpec, workspace: Path, configuration: str, staging: Path) -> list[list[str]]:
    if target.kind == "prebuilt_xcframework":
        return []
    effective_config = "Debug" if target.debug_only else configuration
    ios_archive = staging / f"{target.name}-iphoneos.xcarchive"
    sim_archive = staging / f"{target.name}-iphonesimulator.xcarchive"
    xcframework_out = staging / f"{target.name}.xcframework"
    common = [
        "xcodebuild",
        "archive",
        "-workspace",
        str(workspace),
        "-scheme",
        target.scheme or target.name,
        "-configuration",
        effective_config,
        "SKIP_INSTALL=NO",
        "BUILD_LIBRARY_FOR_DISTRIBUTION=YES",
        "ENABLE_USER_SCRIPT_SANDBOXING=NO",
    ]
    return [
        [
            *common,
            "-destination",
            "generic/platform=iOS",
            "-archivePath",
            str(ios_archive),
        ],
        [
            *common,
            "-destination",
            "generic/platform=iOS Simulator",
            "-archivePath",
            str(sim_archive),
        ],
        [
            "xcodebuild",
            "-create-xcframework",
            "-framework",
            str(ios_archive / "Products/Library/Frameworks" / f"{target.name}.framework"),
            "-framework",
            str(sim_archive / "Products/Library/Frameworks" / f"{target.name}.framework"),
            "-output",
            str(xcframework_out),
        ],
    ]


def validate_inputs(targets: list[TargetSpec]) -> list[str]:
    missing: list[str] = []
    for target in targets:
        path = ROOT / target.source_path
        if target.kind == "prebuilt_xcframework":
            if not (path.is_dir() and (path / "Info.plist").is_file()):
                missing.append(target.source_path)
        else:
            if not path.is_file():
                missing.append(target.source_path)
    return missing


def zip_xcframework(xcframework_dir: Path, destination_zip: Path) -> None:
    if not (xcframework_dir.is_dir() and (xcframework_dir / "Info.plist").is_file()):
        raise ValueError(f"无效 XCFramework 目录（缺少 Info.plist）：{xcframework_dir}")
    destination_zip.parent.mkdir(parents=True, exist_ok=True)
    parent = xcframework_dir.parent
    files = sorted(path for path in xcframework_dir.rglob("*") if path.is_file())
    if not files:
        raise ValueError(f"XCFramework 目录为空：{xcframework_dir}")
    with zipfile.ZipFile(destination_zip, "w", zipfile.ZIP_DEFLATED) as bundle:
        for file_path in files:
            if file_path.is_symlink():
                raise ValueError(f"XCFramework 禁止包含符号链接：{file_path}")
            info = zipfile.ZipInfo(file_path.relative_to(parent).as_posix(), date_time=(2026, 1, 1, 0, 0, 0))
            info.compress_type = zipfile.ZIP_DEFLATED
            bundle.writestr(info, file_path.read_bytes())


def render_swift_binary_targets(artifacts: list[dict]) -> str:
    lines = ["// Generated by scripts/build_ios_xcframeworks.py"]
    for item in artifacts:
        checksum = item["checksum"] or "<SHA256_CHECKSUM>"
        lines.append(
            f'.binaryTarget(\n'
            f'    name: "{item["swiftTarget"]}",\n'
            f'    url: "{item["url"]}",\n'
            f'    checksum: "{checksum}"\n'
            f'),'
        )
    return "\n".join(lines)


def verify_manifest(manifest_path: Path) -> None:
    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    if manifest.get("schemaVersion") != 1:
        raise ValueError("xcframework-manifest.json schemaVersion 必须为 1")
    artifacts = manifest.get("artifacts")
    if not isinstance(artifacts, list) or not artifacts:
        raise ValueError("xcframework-manifest.json artifacts 不能为空")
    base_dir = manifest_path.parent
    for entry in artifacts:
        zip_name = entry["zipName"]
        if Path(zip_name).name != zip_name:
            raise ValueError(f"非法的 zipName：{zip_name}")
        zip_path = base_dir / zip_name
        if not zip_path.is_file():
            raise ValueError(f"缺少 XCFramework 归档：{zip_path}")
        actual_size = zip_path.stat().st_size
        if actual_size != entry.get("size"):
            raise ValueError(f"文件大小不匹配：{zip_name} (actual={actual_size}, manifest={entry.get('size')})")
        actual_sha = sha256_file(zip_path)
        if actual_sha != entry.get("checksum"):
            raise ValueError(f"SHA-256 校验失败：{zip_name}")
        expected_plist = f"{entry['name']}.xcframework/Info.plist"
        with zipfile.ZipFile(zip_path) as bundle:
            names = set()
            for item in bundle.infolist():
                posix = PurePosixPath(item.filename)
                if posix.is_absolute() or ".." in posix.parts or "\\" in item.filename:
                    raise ValueError(f"归档存在越界路径：{zip_name} -> {item.filename}")
                if ((item.external_attr >> 16) & 0o170000) == 0o120000:
                    raise ValueError(f"归档禁止包含符号链接：{zip_name} -> {item.filename}")
                names.add(item.filename)
            if expected_plist not in names:
                raise ValueError(f"归档缺少 {expected_plist}：{zip_name}")
        print(f"PASS {zip_name}: size={actual_size}, sha256={actual_sha}")


def run_build(args: argparse.Namespace) -> None:
    release = load_release_config()
    version = release["version"]
    tag = release["tagPrefix"] + version
    base_url = (args.base_url or f"https://github.com/{release['repository']}/releases/download/{tag}").rstrip("/")
    targets = select_targets(args.targets, args.include_angle)
    missing = validate_inputs(targets)
    if missing:
        raise ValueError(f"缺少构建输入文件或框架：{', '.join(missing)}")

    output_dir = args.output.resolve()
    workspace = args.workspace.resolve()

    if args.dry_run:
        preview_staging = output_dir / ".staging"
        matrix = []
        for target in targets:
            effective_config = "Debug" if target.debug_only else args.configuration
            zip_name = f"{target.name}-{version}.xcframework.zip"
            matrix.append({
                "name": target.name,
                "swiftTarget": target.swift_target,
                "kind": target.kind,
                "sourcePath": target.source_path,
                "configuration": effective_config,
                "optional": target.optional,
                "debugOnly": target.debug_only,
                "slices": list(target.slices),
                "zipName": zip_name,
                "outputPath": str(output_dir / zip_name),
                "url": f"{base_url}/{zip_name}",
                "checksum": None,
                "commands": [" ".join(cmd) for cmd in build_commands(target, workspace, args.configuration, preview_staging)],
                "description": target.description,
            })
        plan = {
            "schemaVersion": 1,
            "mode": "dry-run",
            "version": version,
            "tag": tag,
            "lynxVersion": release["lynxVersion"],
            "primjsVersion": release["primjsVersion"],
            "workspace": str(workspace),
            "outputDir": str(output_dir),
            "manifestPath": str(output_dir / "xcframework-manifest.json"),
            "targetsCount": len(matrix),
            "artifacts": matrix,
            "swiftPackageSnippet": render_swift_binary_targets(matrix),
        }
        print(json.dumps(plan, ensure_ascii=False, indent=2))
        return

    if not shutil.which("xcodebuild"):
        raise ValueError("未检测到 xcodebuild；请在安装了 Xcode 的 macOS 环境运行，或使用 --dry-run 预览构建矩阵")
    if any(target.kind == "source_pod" for target in targets) and not workspace.exists():
        raise ValueError(f"未找到 Xcode Workspace：{workspace}；请先在 ios/ 目录执行 pod install")

    output_dir.mkdir(parents=True, exist_ok=True)
    artifacts = []
    with tempfile.TemporaryDirectory(prefix="aloka-xcframework-build-") as temp_dir:
        staging = Path(temp_dir)
        for target in targets:
            effective_config = "Debug" if target.debug_only else args.configuration
            zip_name = f"{target.name}-{version}.xcframework.zip"
            zip_path = output_dir / zip_name
            if target.kind == "prebuilt_xcframework":
                xcframework_dir = ROOT / target.source_path
            else:
                for cmd in build_commands(target, workspace, args.configuration, staging):
                    subprocess.run(cmd, cwd=ROOT, check=True)
                xcframework_dir = staging / f"{target.name}.xcframework"
            zip_xcframework(xcframework_dir, zip_path)
            checksum = sha256_file(zip_path)
            artifacts.append({
                "name": target.name,
                "swiftTarget": target.swift_target,
                "kind": target.kind,
                "sourcePath": target.source_path,
                "configuration": effective_config,
                "optional": target.optional,
                "debugOnly": target.debug_only,
                "slices": list(target.slices),
                "zipName": zip_name,
                "url": f"{base_url}/{zip_name}",
                "size": zip_path.stat().st_size,
                "checksum": checksum,
                "description": target.description,
            })

    manifest = {
        "schemaVersion": 1,
        "version": version,
        "tag": tag,
        "lynxVersion": release["lynxVersion"],
        "primjsVersion": release["primjsVersion"],
        "artifacts": artifacts,
        "swiftPackageSnippet": render_swift_binary_targets(artifacts),
    }
    manifest_path = output_dir / "xcframework-manifest.json"
    manifest_path.write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    verify_manifest(manifest_path)
    print(f"已产出 {len(artifacts)} 份预编译 XCFramework 归档与 SwiftPM checksum 清单：{manifest_path}")


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--targets",
        default="all",
        help="构建目标（逗号分隔或 all，默认 all）",
    )
    parser.add_argument(
        "--include-angle",
        action=argparse.BooleanOptionalAction,
        default=True,
        help="是否包含 ios/Frameworks 下预编译 libEGL/libGLESv2 XCFramework（默认包含）",
    )
    parser.add_argument("--output", type=Path, default=DEFAULT_OUTPUT, help="输出目录（默认 dist/native/ios/xcframeworks）")
    parser.add_argument("--workspace", type=Path, default=DEFAULT_WORKSPACE, help="Xcode workspace 路径")
    parser.add_argument("--configuration", choices=("Release", "Debug"), default="Release", help="构建配置（DebugKit 固定 Debug）")
    parser.add_argument("--base-url", default="", help="SwiftPM binaryTarget 下载根 URL")
    parser.add_argument("--dry-run", action="store_true", help="仅校验输入并输出构建矩阵 JSON，不运行 xcodebuild")
    parser.add_argument("--verify-manifest", type=Path, help="校验已生成的 xcframework-manifest.json 与 zip 文件")
    args = parser.parse_args()

    if args.verify_manifest:
        verify_manifest(args.verify_manifest)
    else:
        run_build(args)


if __name__ == "__main__":
    try:
        main()
    except (ValueError, OSError, KeyError, subprocess.CalledProcessError) as error:
        print(f"iOS XCFramework 构建/校验失败：{error}", file=sys.stderr)
        sys.exit(1)
