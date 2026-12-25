#!/usr/bin/env python3
"""三端原生版本与发布资产的统一入口；不自动编译或上传。"""

import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import subprocess
import sys
import xml.etree.ElementTree as ET
import zipfile


ROOT = Path(__file__).resolve().parents[1]
VERSION = re.compile(r"(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-[0-9A-Za-z]+(?:[.-][0-9A-Za-z]+)*)?")
CORE_ANDROID_MODULES = {"lynx-bom", "lynx-shell", "lynx-capacitor", "lynx-map", "lynx-debug-tool"}
ALL_PLATFORMS = ("android", "ios", "harmony")
OWN_POD_DEPENDENCY = re.compile(
    r"([A-Za-z_][A-Za-z0-9_]*\.dependency\s+'(LynxShellKit|LynxMapKit|LynxCapacitorKit|LynxShellDebugKit)(?:/[A-Za-z0-9_]+)?',\s*)'([^']+)'"
)


def run(*command, env=None):
    return subprocess.check_output(command, cwd=ROOT, env=env, text=True).strip()


def parse_platforms(raw):
    if raw is None:
        return ["android", "ios"]
    if isinstance(raw, (list, tuple)):
        tokens = [str(item).strip().lower() for item in raw if str(item).strip()]
    else:
        text = str(raw).strip().lower()
        if not text:
            raise ValueError("platforms 不能为空")
        if text == "all":
            return list(ALL_PLATFORMS)
        tokens = [item.strip() for item in text.split(",") if item.strip()]
    if not tokens:
        raise ValueError("platforms 不能为空")
    if "all" in tokens:
        return list(ALL_PLATFORMS)
    invalid = [item for item in tokens if item not in ALL_PLATFORMS]
    if invalid:
        raise ValueError(f"不支持的平台参数：{', '.join(invalid)}（可选：android,ios,harmony 或 all）")
    return [platform for platform in ALL_PLATFORMS if platform in tokens]


def config():
    data = json.loads((ROOT / "native-release.json").read_text(encoding="utf-8"))
    if data["schemaVersion"] != 1 or not VERSION.fullmatch(data["version"]):
        raise ValueError("native-release.json 版本格式不合法")
    if data["tagPrefix"] != "native-v":
        raise ValueError("原生发布 tag 前缀必须为 native-v")
    if not re.fullmatch(r"[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+", data["repository"]):
        raise ValueError("GitHub repository 必须为 owner/repo")
    if data["harmony"]["gfxVersion"] != data["harmony"]["lynxVersion"]:
        raise ValueError("gfx 与 Lynx Core 必须为同一 ABI 版本")
    if not re.fullmatch(r"[a-z][a-z0-9]*(?:\.[a-z][a-z0-9]*)+", data["android"]["groupId"]):
        raise ValueError("Maven groupId 必须为合法小写命名空间")
    modules = data["android"]["modules"]
    if not isinstance(modules, dict) or not CORE_ANDROID_MODULES.issubset(set(modules)):
        missing = sorted(CORE_ANDROID_MODULES - set(modules or ()))
        raise ValueError(f"Android 发布模块缺少核心必需模块：{', '.join(missing)}")
    if any(not re.fullmatch(r"[a-z][a-z0-9-]+", key) for key in modules):
        raise ValueError("Android Gradle 模块名不合法")
    if any(not re.fullmatch(r"[a-z][a-z0-9-]+", name) for name in modules.values()):
        raise ValueError("Maven artifactId 不合法")
    return data


def write_json(path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def digest(path):
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def check_versions(data, platforms=("android", "ios")):
    selected = set(parse_platforms(platforms))
    expected_npm_version = data.get("npmVersion", data["version"])
    for pkg_json in sorted((ROOT / "packages").glob("*/package.json")):
        pkg = json.loads(pkg_json.read_text(encoding="utf-8"))
        if pkg.get("version") != expected_npm_version:
            raise ValueError(f"{pkg_json.relative_to(ROOT)} 未同步到 {expected_npm_version}")
    if "ios" in selected:
        for relative in data["ios"]["podspecs"]:
            text = (ROOT / relative).read_text(encoding="utf-8")
            found = re.search(r"spec\.version\s*=\s*'([^']+)'", text)
            if found is None or found.group(1) != data["version"]:
                raise ValueError(f"{relative} 未同步到 {data['version']}")
            dependencies = OWN_POD_DEPENDENCY.findall(text)
            if any(version != data["version"] for _, _, version in dependencies):
                raise ValueError(f"{relative} 的自有依赖未同步同版")
    if "harmony" in selected:
        for module in ("lynx_shell_kit", "lynx_capacitor_kit"):
            package = json.loads((ROOT / f"harmony/{module}/oh-package.json5").read_text(encoding="utf-8"))
            if package["version"] != data["version"]:
                raise ValueError(f"{module} 未同步到 {data['version']}")
        parameter = json.loads((ROOT / "harmony/parameter.json").read_text(encoding="utf-8"))
        if parameter["dependencies"] != {"lynx_version": data["harmony"]["lynxVersion"], "primjs_version": data["harmony"]["primjsVersion"]}:
            raise ValueError("发布配置与已安装的 Harmony 引擎版本不一致")


def set_version(value):
    if not VERSION.fullmatch(value):
        raise ValueError("版本必须为 SemVer，不能包含路径或构建元数据")
    data = config()
    changes = {}
    for relative in data["ios"]["podspecs"]:
        path = ROOT / relative
        text, count = re.subn(r"spec\.version\s*=\s*'[^']+'", f"spec.version = '{value}'", path.read_text(encoding="utf-8"))
        if count != 1:
            raise ValueError(f"{relative} 版本声明数量异常，未写入任何文件")
        text = OWN_POD_DEPENDENCY.sub(lambda match: match.group(1) + repr(value), text)
        changes[path] = text
    for module in ("lynx_shell_kit", "lynx_capacitor_kit"):
        path = ROOT / f"harmony/{module}/oh-package.json5"
        if path.is_file():
            package = json.loads(path.read_text(encoding="utf-8"))
            package["version"] = value
            changes[path] = json.dumps(package, ensure_ascii=False, indent=2) + "\n"
    for pkg_json in sorted((ROOT / "packages").glob("*/package.json")):
        pkg = json.loads(pkg_json.read_text(encoding="utf-8"))
        pkg["version"] = value
        changes[pkg_json] = json.dumps(pkg, ensure_ascii=False, indent=2) + "\n"
    data["version"] = value
    data["npmVersion"] = value
    changes[ROOT / "native-release.json"] = json.dumps(data, ensure_ascii=False, indent=2) + "\n"
    for path, text in changes.items():
        path.write_text(text, encoding="utf-8")
    print(f"已同步原生版本 {value}；未打 tag、未构建、未发布")


def metadata(mode, requested_tag, platforms="android,ios"):
    data = config()
    selected = parse_platforms(platforms)
    check_versions(data, platforms=selected)
    sha = run("git", "rev-parse", "HEAD")
    expected_sha = os.environ.get("GITHUB_SHA", sha)
    if sha != expected_sha:
        raise ValueError("checkout 与本次 workflow sourceSHA 不一致")
    tag = data["tagPrefix"] + data["version"]
    if requested_tag and requested_tag != tag:
        raise ValueError("输入 tag 与原生版本不一致")
    main_dispatch = os.environ.get("GITHUB_REF") == "refs/heads/main"
    trusted = main_dispatch and run("git", "rev-parse", "origin/main") == sha
    if mode == "publish" and not trusted:
        raise ValueError("发布必须从当前 main 手动触发，不接受分支、旧提交或移动后的 main")
    android_enabled = "android" in selected
    ios_enabled = "ios" in selected
    harmony_requested = "harmony" in selected
    harmony_enabled = harmony_requested and trusted and os.environ.get("HARMONY_RUNNER_READY") == "true"
    if mode == "publish" and harmony_requested and not harmony_enabled:
        raise ValueError("发布包含 harmony 平台时需要已配置的 Harmony Runner；请先设置 HARMONY_RUNNER_READY=true，或改用 --platforms android,ios")
    result = {
        "version": data["version"],
        "tag": tag,
        "source_sha": sha,
        "trusted": str(trusted).lower(),
        "gradle": data["android"]["gradleVersion"],
        "java": data["android"]["javaVersion"],
        "repository": data["repository"],
        "platforms": ",".join(selected),
        "android_enabled": str(android_enabled).lower(),
        "ios_enabled": str(ios_enabled).lower(),
        "harmony_enabled": str(harmony_enabled).lower(),
        "artifact_suffix": os.environ.get("GITHUB_RUN_ID", "local") + "-" + os.environ.get("GITHUB_RUN_ATTEMPT", "local"),
        "attempt": os.environ.get("GITHUB_RUN_ATTEMPT", "local"),
    }
    if os.environ.get("GITHUB_REPOSITORY", data["repository"]) != data["repository"]:
        raise ValueError("当前 workflow 仓库与发布元数据不一致")
    output = os.environ.get("GITHUB_OUTPUT")
    if output:
        with open(output, "a", encoding="utf-8") as stream:
            for key, value in result.items():
                stream.write(f"{key}={value}\n")
    print(json.dumps(result, ensure_ascii=False))


def archive(directory, output):
    files = sorted(path for path in directory.rglob("*") if path.is_file())
    if not files:
        raise ValueError(f"没有发布文件：{directory}")
    with zipfile.ZipFile(output, "w", zipfile.ZIP_DEFLATED) as bundle:
        for path in files:
            if path.is_symlink():
                raise ValueError(f"发布文件不允许软链接：{path.name}")
            bundle.write(path, path.relative_to(directory).as_posix())


def _parse_pom_coordinates(pom_file):
    root = ET.parse(pom_file).getroot()
    local_name = root.tag.split("}", 1)[-1]
    if local_name != "project":
        raise ValueError(f"POM 根元素必须为 project：{pom_file.name}")
    fields = {}
    for child in root:
        tag = child.tag.split("}", 1)[-1]
        if tag in ("groupId", "artifactId", "version", "packaging"):
            if tag in fields:
                raise ValueError(f"POM 字段重复 ({tag})：{pom_file.name}")
            fields[tag] = (child.text or "").strip()
    return fields


def package_android(output):
    data = config()
    maven = output / "maven"
    group = data["android"]["groupId"]
    version = data["version"]
    release_aars = []
    for module_name, artifact in data["android"]["modules"].items():
        version_dir = maven / group.replace(".", "/") / artifact / version
        pom_file = version_dir / f"{artifact}-{version}.pom"
        module_file = version_dir / f"{artifact}-{version}.module"
        if not pom_file.is_file() or pom_file.stat().st_size == 0:
            raise ValueError(f"缺少或空的 Maven POM：{artifact}")
        if not module_file.is_file() or module_file.stat().st_size == 0:
            raise ValueError(f"缺少或空的 Gradle Module Metadata：{artifact}")

        pom_coords = _parse_pom_coordinates(pom_file)
        if (pom_coords.get("groupId"), pom_coords.get("artifactId"), pom_coords.get("version")) != (group, artifact, version):
            raise ValueError(f"POM Maven 坐标不一致：{artifact}")

        module = json.loads(module_file.read_text(encoding="utf-8"))
        component = module["component"]
        if (component["group"], component["module"], component["version"]) != (group, artifact, version):
            raise ValueError(f"错误 Maven 坐标：{artifact}")
        variants = module.get("variants") or []
        if not variants:
            raise ValueError(f"{artifact} 的 .module 缺少 variants")

        if module_name == "lynx-bom":
            if pom_coords.get("packaging") != "pom":
                raise ValueError(f"BOM POM packaging 必须为 pom：{artifact}")
            for variant in variants:
                if variant.get("files"):
                    raise ValueError(f"BOM 模块不应包含二进制 files：{artifact}")
            unexpected_bins = [
                path.name for path in version_dir.iterdir()
                if path.is_file() and path.suffix in (".aar", ".jar")
            ]
            if unexpected_bins:
                raise ValueError(f"BOM 版本目录不应包含 AAR/JAR：{', '.join(unexpected_bins)}")
            continue

        builds = {variant.get("attributes", {}).get("com.android.build.api.attributes.BuildTypeAttr") for variant in variants}
        expected = {"debug"} if module_name == "lynx-debug-tool" else {"debug", "release"}
        if not expected.issubset(builds) or (expected == {"debug"} and "release" in builds):
            raise ValueError(f"{artifact} 的 Debug/Release 发布 variant 不正确")
        observed_files = set()
        for variant in variants:
            for item in variant.get("files", []):
                name = item["name"]
                if Path(name).name != name or not (version_dir / name).is_file():
                    raise ValueError(f"{artifact} 引用缺失或越界产物")
                observed_files.add(name)
                if variant.get("attributes", {}).get("com.android.build.api.attributes.BuildTypeAttr") == "release" and name.endswith(".aar"):
                    release_aars.append(str(version_dir / name))
        expected_files = {
            f"{artifact}-{version}-{build}{suffix}"
            for build in expected
            for suffix in (".aar", "-sources.jar")
        }
        if not expected_files.issubset(observed_files):
            missing = sorted(expected_files - observed_files)
            raise ValueError(f"{artifact} 缺少 AAR 或 sources 产物：{', '.join(missing)}")

    if not release_aars:
        raise ValueError("未发现任何 Android Release AAR，无法执行 Debug 隔离检查")
    # 复用项目现有产物检查，保护正式 AAR 不携带真实 Debug SPI。
    subprocess.run([sys.executable, str(ROOT / "scripts/check_debug_tool_release.py"), "--android", *sorted(set(release_aars))], check=True)
    archive(maven, output / f"lynx-android-maven-{version}.zip")


def export_ios(output):
    data = config()
    specs = output / "Specs"
    env = dict(os.environ, LYNX_NATIVE_REMOTE_SPEC="1")
    own_names = {Path(path).stem for path in data["ios"]["podspecs"]}
    observed_names = set()
    roots = {name: f"ios/{name}/" for name in own_names}

    def brace_patterns(pattern):
        match = re.search(r"\{([^{}]+)\}", pattern)
        if match is None:
            return [pattern]
        result = []
        for option in match.group(1).split(","):
            result.extend(brace_patterns(pattern[:match.start()] + option + pattern[match.end():]))
        return result

    def contains_symlink(path):
        current = ROOT
        for part in path.relative_to(ROOT).parts:
            current = current / part
            if current.is_symlink():
                return True
        if path.is_dir():
            for child in path.rglob("*"):
                if child.is_symlink():
                    return True
        return False

    def paths(name, field, value):
        patterns = [value] if isinstance(value, str) else value
        if not isinstance(patterns, list) or not patterns:
            raise ValueError(f"{name}.{field} 必须声明真实路径")
        for pattern in patterns:
            if not isinstance(pattern, str) or "\\" in pattern or ".." in Path(pattern).parts:
                raise ValueError(f"{name}.{field} 不允许越界路径")
            allowed = (roots[name],)
            if name == "LynxShellKit":
                if field == "source_files":
                    allowed += ("ios/OtaIOSSDK/Sources/OtaIOSSDK/",)
                if field in ("vendored_frameworks", "preserve_paths", "source_files", "public_header_files"):
                    allowed += ("ios/Frameworks/",)
            if not pattern.startswith(allowed):
                raise ValueError(f"{name}.{field} 未使用允许的 Git 根路径：{pattern}")
            raw_matches = [path for expanded in brace_patterns(pattern) for path in ROOT.glob(expanded)]
            if field in ("vendored_frameworks", "preserve_paths"):
                matches = [
                    path for path in raw_matches
                    if path.is_file() or (path.is_dir() and any(child.is_file() for child in path.rglob("*")))
                ]
            else:
                matches = [path for path in raw_matches if path.is_file()]
            if not matches or any(contains_symlink(path) or not path.resolve().is_relative_to(ROOT) for path in matches):
                raise ValueError(f"{name}.{field} 没有实际文件或含软链接：{pattern}")

    def collect_resource_bundles(values):
        bundles = dict(values.get("resource_bundles", {}))
        for subspec in values.get("subspecs", []):
            if subspec.get("name") == "Core":
                bundles.update(subspec.get("resource_bundles", {}))
        return bundles

    def validate_own(spec):
        name = spec["name"]
        if spec["version"] != data["version"] or spec["source"] != {"git": f"https://github.com/{data['repository']}.git", "tag": data["tagPrefix"] + spec["version"]}:
            raise ValueError(f"{name} 的源码仓库、tag或版本错误")

        def attributes(values):
            for field in ("source_files", "public_header_files", "vendored_frameworks", "preserve_paths"):
                if field in values:
                    paths(name, field, values[field])
            for value in values.get("resource_bundles", {}).values():
                paths(name, "resource_bundles", value)
            for dependency, requirements in values.get("dependencies", {}).items():
                dep_pod = dependency.split("/")[0]
                if dep_pod in own_names:
                    # CocoaPods 同一 Pod 内 subspec 间依赖允许省略版本号（自动锁定同版）。
                    if dep_pod == name and requirements == []:
                        continue
                    if requirements not in ([data["version"]], ["= " + data["version"]]):
                        raise ValueError(f"{name} 的自有依赖 {dependency} 未固定同版")
            for subspec in values.get("subspecs", []):
                attributes(subspec)

        attributes(spec)
        privacy = {
            "LynxShellKit": ("LynxShellKitPrivacy", ["ios/LynxShellKit/Resources/PrivacyInfo.xcprivacy"]),
            "LynxCapacitorKit": ("LynxCapacitorKitPrivacy", ["ios/LynxCapacitorKit/Resources/PrivacyInfo.xcprivacy"]),
        }
        if name in privacy:
            bundle_name, expected_files = privacy[name]
            observed_bundles = collect_resource_bundles(spec)
            if observed_bundles.get(bundle_name) != expected_files:
                raise ValueError(f"{name} 隐私资源Bundle声明不正确")

    for relative in data["ios"]["podspecs"] + data["ios"]["additionalSpecs"]:
        spec = json.loads(run("pod", "ipc", "spec", str(ROOT / relative), env=env))
        name, version = spec["name"], spec["version"]
        if name != Path(relative).stem or name in observed_names:
            raise ValueError("Pod名字与发布清单不一致或重复")
        observed_names.add(name)
        if relative in data["ios"]["podspecs"]:
            validate_own(spec)
        write_json(specs / name / version / f"{name}.podspec.json", spec)
    if not own_names.issubset(observed_names):
        raise ValueError("未导出全部自有Pod")
    archive(specs, output / f"lynx-ios-specs-{data['version']}.zip")


def receipt(platform, output):
    data = config()
    sha = run("git", "rev-parse", "HEAD")
    if sha != os.environ.get("NATIVE_SOURCE_SHA", sha):
        raise ValueError("产物 sourceSHA 与构建 checkout 不一致")
    files = sorted(path for path in output.iterdir() if path.is_file() and path.suffix in (".zip", ".har"))
    expected = {"android": 1, "ios": 1, "harmony": 3}[platform]
    if len(files) != expected:
        raise ValueError(f"{platform} 发布文件数量错误")
    write_json(output / "platform.json", {"schemaVersion": 1, "platform": platform, "version": data["version"],
        "sourceSHA": sha, "runId": os.environ.get("GITHUB_RUN_ID", "local"),
        "runAttempt": os.environ.get("GITHUB_RUN_ATTEMPT", "local"),
        "files": [{"name": path.name, "size": path.stat().st_size, "sha256": digest(path)} for path in files]})


def android_consumer(maven, output):
    data = config()
    android = data["android"]
    if output.exists() and any(output.iterdir()):
        raise ValueError("最小消费工程目录必须为空，禁止覆盖业务工程")
    output.mkdir(parents=True, exist_ok=True)
    repository_uri = maven.resolve().as_uri()
    (output / "gradle.properties").write_text(
        "org.gradle.jvmargs=-Xmx2048m -Dfile.encoding=UTF-8\n"
        "android.useAndroidX=true\n"
        "android.nonTransitiveRClass=true\n",
        encoding="utf-8",
    )
    (output / "settings.gradle.kts").write_text(
        f'''pluginManagement {{
    repositories {{
        google()
        mavenCentral()
        gradlePluginPortal()
    }}
}}
dependencyResolutionManagement {{
    repositoriesMode.set(RepositoriesMode.FAIL_ON_PROJECT_REPOS)
    repositories {{
        maven {{ url = uri("{repository_uri}") }}
        google()
        mavenCentral()
    }}
}}
rootProject.name = "AlokaLynxNativeConsumer"
include(":app")
''',
        encoding="utf-8",
    )
    (output / "build.gradle.kts").write_text(
        f'''plugins {{
    id("com.android.application") version "{android["agpVersion"]}" apply false
    id("org.jetbrains.kotlin.android") version "{android["kotlinVersion"]}" apply false
}}
''',
        encoding="utf-8",
    )
    app = output / "app"
    app.mkdir()
    group = android["groupId"]
    modules = android["modules"]
    bom_coordinate = f"{group}:{modules['lynx-bom']}:{data['version']}"
    shell_coordinate = f"{group}:{modules['lynx-shell']}"
    capacitor_coordinate = f"{group}:{modules['lynx-capacitor']}"
    debug_coordinate = f"{group}:{modules['lynx-debug-tool']}"
    (app / "build.gradle.kts").write_text(
        f'''plugins {{
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}}

android {{
    namespace = "com.aloka.lynx.nativeconsumer"
    compileSdk = {android["compileSdk"]}
    defaultConfig {{
        applicationId = "com.aloka.lynx.nativeconsumer"
        minSdk = {android["minSdk"]}
        targetSdk = {android["compileSdk"]}
        versionCode = 1
        versionName = "1.0.0"
    }}
    compileOptions {{
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }}
    kotlinOptions {{
        jvmTarget = "17"
    }}
}}

dependencies {{
    implementation(platform("{bom_coordinate}"))
    implementation("{shell_coordinate}")
    implementation("{capacitor_coordinate}")
    debugImplementation("{debug_coordinate}")
}}
''',
        encoding="utf-8",
    )
    source = app / "src/main/java/com/aloka/lynx/nativeconsumer"
    source.mkdir(parents=True)
    (app / "src/main/AndroidManifest.xml").write_text(
        '<manifest xmlns:android="http://schemas.android.com/apk/res/android">\n'
        '    <application android:theme="@android:style/Theme.Material.Light.NoActionBar" />\n'
        '</manifest>\n',
        encoding="utf-8",
    )
    (source / "SdkTypes.kt").write_text(
        '''package com.aloka.lynx.nativeconsumer

import com.aloka.lynx.LynxHost
import com.aloka.lynx.LynxPrivacyConsent
import com.example.lynxcapacitormodule.LynxCapacitorModule

object SdkTypes {
    val types = arrayOf(
        LynxHost::class.java,
        LynxPrivacyConsent::class.java,
        LynxCapacitorModule::class.java,
    )
}
''',
        encoding="utf-8",
    )
    debug = app / "src/debug/java/com/aloka/lynx/nativeconsumer"
    debug.mkdir(parents=True)
    (debug / "DebugTypes.kt").write_text(
        '''package com.aloka.lynx.nativeconsumer

import com.example.lynxshell.debug.LynxDebugTool

object DebugTypes {
    val type = LynxDebugTool::class.java
}
''',
        encoding="utf-8",
    )
    print(f"已生成仅依赖 Staging Maven（BOM {bom_coordinate}）的最小消费工程：{output}")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest="command", required=True)
    check = commands.add_parser("check")
    check.add_argument("--platforms", default="android,ios", help="校验目标平台：android,ios（默认）或 all")
    version = commands.add_parser("set-version")
    version.add_argument("version")
    meta = commands.add_parser("ci-metadata")
    meta.add_argument("--mode", choices=("verify", "publish"), required=True)
    meta.add_argument("--tag", default="")
    meta.add_argument("--platforms", default="android,ios", help="目标平台：android,ios（默认）或 all")
    package = commands.add_parser("package")
    package.add_argument("--platform", choices=("android", "ios", "harmony"), required=True)
    package.add_argument("--output", type=Path, required=True)
    consumer = commands.add_parser("android-consumer")
    consumer.add_argument("--maven", type=Path, required=True)
    consumer.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    if args.command == "set-version":
        set_version(args.version)
    elif args.command == "ci-metadata":
        metadata(args.mode, args.tag, args.platforms)
    elif args.command == "check":
        selected = parse_platforms(args.platforms)
        check_versions(config(), platforms=selected)
        print(f"原生版本配置一致（平台：{','.join(selected)}）；未构建或发布")
    elif args.command == "android-consumer":
        android_consumer(args.maven, args.output)
    else:
        args.output.mkdir(parents=True, exist_ok=True)
        if args.platform == "android":
            package_android(args.output)
        elif args.platform == "ios":
            export_ios(args.output)
        receipt(args.platform, args.output)


if __name__ == "__main__":
    try:
        main()
    except (ValueError, OSError, KeyError, subprocess.CalledProcessError, ET.ParseError) as error:
        print(f"原生发布操作失败：{error}", file=sys.stderr)
        sys.exit(1)
