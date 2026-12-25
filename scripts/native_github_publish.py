#!/usr/bin/env python3
"""整合本次 CI 的固定资产，并显式发布 Draft、Specs 和最终 Release。"""

import argparse
import base64
import hashlib
import json
import os
from pathlib import Path, PurePosixPath
import shutil
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.request
import urllib.parse
import xml.etree.ElementTree as ET
import zipfile

from native_release import ROOT, config, digest, parse_platforms, write_json


def gh(*args):
    return subprocess.check_output(["gh", *args], cwd=ROOT, text=True).strip()


def command(*args, cwd=None, env=None):
    return subprocess.check_output(args, cwd=cwd or ROOT, env=env, text=True).strip()


def identity():
    data = config()
    sha = command("git", "rev-parse", "HEAD")
    if sha != os.environ["NATIVE_SOURCE_SHA"]:
        raise ValueError("发布 checkout 与已构建 sourceSHA 不一致")
    return data, sha, data["tagPrefix"] + data["version"]


def expected_assets(data, platforms=None):
    version = data["version"]
    selected = parse_platforms(platforms) if platforms is not None else ["android", "ios", "harmony"]
    mapping = {
        "android": {f"lynx-android-maven-{version}.zip"},
        "ios": {f"lynx-ios-specs-{version}.zip"},
        "harmony": {
            f"lynx-shell-kit-{version}.har",
            f"lynx-capacitor-kit-{version}.har",
            f"lynx-gfx-{data['harmony']['gfxVersion']}.har",
        },
    }
    return {platform: mapping[platform] for platform in selected}


def assemble(inputs, output, platforms="android,ios"):
    data, sha, tag = identity()
    selected = parse_platforms(platforms)
    if output.exists() and any(output.iterdir()):
        raise ValueError("整合输出目录必须为空")
    output.mkdir(parents=True, exist_ok=True)
    receipts = []
    for platform, names in expected_assets(data, selected).items():
        directory = inputs / platform
        receipt = json.loads((directory / "platform.json").read_text(encoding="utf-8"))
        if receipt["platform"] != platform or receipt["version"] != data["version"] or receipt["sourceSHA"] != sha:
            raise ValueError(f"{platform} 资产来源或版本不一致")
        if receipt["runId"] != os.environ["GITHUB_RUN_ID"] or receipt["runAttempt"] != os.environ["NATIVE_BUILD_ATTEMPT"]:
            raise ValueError(f"{platform} 资产不属于已批准的构建 run/attempt")
        if {entry["name"] for entry in receipt["files"]} != names:
            raise ValueError(f"{platform} 资产清单不一致")
        if {path.name for path in directory.iterdir()} != names | {"platform.json"}:
            raise ValueError(f"{platform} 含清单外文件")
        for entry in receipt["files"]:
            name = entry["name"]
            if Path(name).name != name or "\\" in name or ".." in name:
                raise ValueError("资产文件名不能包含路径")
            path = directory / name
            if path.is_symlink() or path.stat().st_size != entry["size"] or digest(path) != entry["sha256"]:
                raise ValueError(f"{name} 内容与构建回执不一致")
            shutil.copyfile(path, output / name)
        receipts.append(receipt)
    descriptor = dict(
        data,
        sourceSHA=sha,
        tag=tag,
        publishedPlatforms=selected,
        platformReceipts=receipts,
    )
    write_json(output / "native-release.json", descriptor)
    if "harmony" in selected:
        shutil.copyfile(ROOT / "scripts/native_harmony_release.py", output / "native_harmony_release.py")
    lines = [f"{digest(path)}  {path.name}" for path in sorted(output.iterdir()) if path.is_file()]
    (output / "SHA256SUMS").write_text("\n".join(lines) + "\n", encoding="utf-8")


def verify_release(output):
    data, sha, tag = identity()
    descriptor = json.loads((output / "native-release.json").read_text(encoding="utf-8"))
    if descriptor["sourceSHA"] != sha or descriptor["tag"] != tag or descriptor["version"] != data["version"]:
        raise ValueError("发布描述与 sourceSHA/版本/tag 不一致")
    published_platforms = parse_platforms(descriptor.get("publishedPlatforms") or ["android", "ios", "harmony"])
    expected = set().union(*expected_assets(data, published_platforms).values()) | {"native-release.json"}
    if "harmony" in published_platforms:
        expected.add("native_harmony_release.py")
    actual = {}
    for line in (output / "SHA256SUMS").read_text(encoding="utf-8").splitlines():
        checksum, name = line.split("  ", 1)
        if name in actual or name not in expected or len(checksum) != 64:
            raise ValueError("SHA256SUMS 含重复或清单外文件")
        actual[name] = checksum
    if set(actual) != expected or {path.name for path in output.iterdir()} != expected | {"SHA256SUMS"}:
        raise ValueError("发布资产缺失或超出清单")
    for name, checksum in actual.items():
        path = output / name
        if path.is_symlink() or digest(path) != checksum:
            raise ValueError(f"发布资产校验失败：{name}")
    return data, sha, tag, published_platforms


def verify_published_tag_bundle(output):
    data = config()
    descriptor = json.loads((output / "native-release.json").read_text(encoding="utf-8"))
    sha = descriptor["sourceSHA"]
    tag = descriptor["tag"]
    version = descriptor["version"]
    if tag != data["tagPrefix"] + version:
        raise ValueError("已发布 Release 描述的 tag 与版本不一致")
    published_platforms = parse_platforms(descriptor.get("publishedPlatforms") or ["android", "ios", "harmony"])
    expected = set().union(*expected_assets(descriptor, published_platforms).values()) | {"native-release.json"}
    if "harmony" in published_platforms:
        expected.add("native_harmony_release.py")
    actual = {}
    for line in (output / "SHA256SUMS").read_text(encoding="utf-8").splitlines():
        checksum, name = line.split("  ", 1)
        if name in actual or name not in expected or len(checksum) != 64:
            raise ValueError("SHA256SUMS 含重复或清单外文件")
        actual[name] = checksum
    if set(actual) != expected or {path.name for path in output.iterdir()} != expected | {"SHA256SUMS"}:
        raise ValueError("已发布资产缺失或超出清单")
    for name, checksum in actual.items():
        path = output / name
        if path.is_symlink() or digest(path) != checksum:
            raise ValueError(f"已发布资产校验失败：{name}")
    assert_remote_tag(tag, sha, allow_missing=False)
    return descriptor, sha, tag, published_platforms


def release_info(data, tag):
    result = subprocess.run(["gh", "api", f"repos/{data['repository']}/releases/tags/{tag}"],
                            cwd=ROOT, text=True, capture_output=True)
    if result.returncode == 0:
        return json.loads(result.stdout)
    if "HTTP 404" not in result.stderr:
        raise ValueError("读取 GitHub Release 失败；请核对权限和网络")
    # GitHub /releases/tags/{tag} 端点不返回 draft Release，需通过 releases 列表按 tag_name 查回草稿。
    listing = subprocess.run(["gh", "api", f"repos/{data['repository']}/releases?per_page=100"],
                             cwd=ROOT, text=True, capture_output=True)
    if listing.returncode != 0:
        raise ValueError("列举 GitHub Release/Draft 失败；请核对权限和网络")
    matches = [item for item in json.loads(listing.stdout) if item.get("tag_name") == tag]
    if len(matches) > 1:
        raise ValueError(f"发现多个同名 Release/Draft：{tag}")
    return matches[0] if matches else None


def assert_remote_tag(tag, sha, allow_missing=False):
    remote = command("git", "ls-remote", "origin", f"refs/tags/{tag}", f"refs/tags/{tag}^{{}}")
    if not remote:
        if allow_missing:
            return
        raise ValueError("发布 tag 不存在，未公开 Release")
    lines = [line.split() for line in remote.splitlines()]
    resolved = next((oid for oid, ref in lines if ref.endswith("^{}")), lines[0][0])
    if resolved != sha:
        raise ValueError("远端 tag 已指向另一提交，禁止覆盖或重新打 tag")


def release_notes(data, sha, tag, published_platforms):
    version = data["version"]
    repository = data["repository"]
    source = f"https://github.com/{repository}/blob/{sha}"
    group = data["android"]["groupId"]
    modules = data["android"]["modules"]
    bom = f"{group}:{modules['lynx-bom']}:{version}"
    shell = f"{group}:{modules['lynx-shell']}"
    capacitor = f"{group}:{modules['lynx-capacitor']}"
    map_artifact = f"{group}:{modules['lynx-map']}"
    debug_artifact = f"{group}:{modules['lynx-debug-tool']}"

    platform_labels = {"android": "Android", "ios": "iOS", "harmony": "HarmonyOS"}
    published_summary = " + ".join(platform_labels[p] for p in published_platforms)
    assets = "\n".join(f"- `{name}`" for name in sorted(set().union(*expected_assets(data, published_platforms).values())))

    sections = [f'''# {tag} · Aloka Lynx 原生 SDK ({published_summary})

- **SDK 版本**：`{version}`（固定源码 `{sha}`）
- **本次实际发布平台 (`publishedPlatforms`)**：`{", ".join(published_platforms)}`
- **引擎基线**：Android / iOS 使用 Lynx **{data['lynxVersion']}**、PrimJS **{data['primjsVersion']}**''' + (
        f"；HarmonyOS 使用 Lynx/Gfx **{data['harmony']['lynxVersion']}**、PrimJS **{data['harmony']['primjsVersion']}**。"
        if "harmony" in published_platforms
        else "。（本次未包含 HarmonyOS HAR；如需三端全量发布请配置 Harmony Runner 并选择 `platforms=all`。）"
    ) + '''

如果此页面仍标为 **Draft**，Maven / Specs / 附件的分阶段发布尚未全部完成；公开后再使用以下安装命令。GitHub 自动生成的 Source code 归档仅用于源码下载。''']

    if "android" in published_platforms:
        sections.append(f'''## Android：BOM + 按需模块化接入（`{group}`）

支持**免 Token 公网仓库**（`https://cdn.jsdelivr.net/gh/{repository}@{data['android'].get('mavenBranch', 'native-maven')}`）、GitHub Packages（`https://maven.pkg.github.com/{repository}`）或任意标准免 PAT 私有/公有 Maven 仓（通过 `ALOKA_MAVEN_URL` 发布）：

```kotlin
// settings.gradle.kts（无需任何 GitHub Token）
dependencyResolutionManagement {{
    repositories {{
        google()
        mavenCentral()
        maven {{
            url = uri("https://cdn.jsdelivr.net/gh/{repository}@{data['android'].get('mavenBranch', 'native-maven')}")
            content {{ includeGroup("{group}") }}
        }}
    }}
}}
```

```kotlin
dependencies {{
    implementation(platform("{bom}"))
    implementation("{shell}")
    implementation("{capacitor}")
    // 可选：需要 <lynx-map> 时按需引入，不强绑 Google Play 渠道
    implementation("{map_artifact}")
    // 仅 Debug 引入（内含 Doctor 体检 Tab，绝不进入 Release）
    debugImplementation("{debug_artifact}")
}}
```

入口统一为 `com.aloka.lynx.LynxHost.prepare(...)` + `LynxHost.activate(consent)`。保留 Gradle `.module` 元数据以正确选择 Debug/Release 变体。''')

    if "ios" in published_platforms:
        sections.append(f'''## iOS：SwiftPM 或模块化 CocoaPods Subspecs

### 方式 1：CocoaPods（按需勾选 Subspec，默认 `Core` 零 ANGLE / 零高德 / 零敏感权限框架）

```bash
pod repo add lynx-native-specs https://github.com/{repository}.git {data['ios']['specsBranch']}
```

```ruby
source 'https://github.com/{repository}.git'
source 'https://github.com/lynx-family/Specs.git'
source 'https://cdn.cocoapods.org/'
platform :ios, '14.0'
use_modular_headers!
use_frameworks! :linkage => :static

target 'YourApp' do
  pod 'LynxShellKit', '{version}', :subspecs => ['Core']             # 可按需加 'WebGL', 'Map'
  pod 'LynxCapacitorKit', '{version}', :subspecs => ['Core', 'Media'] # 按实际权限勾选，或 'All'
  pod 'LynxShellDebugKit', '{version}', :configurations => ['Debug']
end
```

### 方式 2：Swift Package Manager (`Package.swift`)

本仓根目录提供 `Package.swift`（`AlokaLynx`），并配套 `scripts/build_ios_xcframeworks.py` 生成预编译 `*.xcframework.zip` 与 SwiftPM checksum 清单。''')

    if "harmony" in published_platforms:
        sections.append(f'''## HarmonyOS：安装同一发行的三个 HAR

在 Harmony 工程根目录执行：

```bash
gh release download {tag} --repo {repository} --pattern native_harmony_release.py
python3 native_harmony_release.py install --version {version} --destination vendor/native --config-root .
```

安装器使用已有 `gh` 认证，验证发行描述、SHA256 与 Gfx 双 ABI，不覆盖不同文件，只打印配置片段。''')

    extra_assets = ["- `native-release.json`：版本、sourceSHA、`publishedPlatforms` 与构建回执",
                    "- `SHA256SUMS`：最终上传字节的校验和"]
    if "harmony" in published_platforms:
        extra_assets.append("- `native_harmony_release.py`：独立 HAR 安装工具")

    sections.append(f'''## 本次附件

{assets}
''' + "\n".join(extra_assets) + f'''

## 快速接入与文档

- **双模式快速上手（全新脚手架 + 嵌入已有原生工程）**：[docs/ALOKA_LYNX_QUICKSTART.md]({source}/docs/ALOKA_LYNX_QUICKSTART.md)
- **发布与消费手册**：[docs/native-github-release.md]({source}/docs/native-github-release.md)
- **Shell 宿主接入**：[MODULE_INTEGRATION.md]({source}/MODULE_INTEGRATION.md)
- **能力模块装配**：[CAPACITOR_DEMO_INTEGRATION.md]({source}/CAPACITOR_DEMO_INTEGRATION.md)

CI 构建、产物与分发校验不替代真机、媒体权限、视觉、性能和 OTA 业务验收。
''')
    return "\n\n".join(sections)


def draft(output):
    data, sha, tag, published_platforms = verify_release(output)
    assert_remote_tag(tag, sha, allow_missing=True)
    existing = release_info(data, tag)
    if existing is None:
        with tempfile.TemporaryDirectory(prefix="native-release-notes-") as folder:
            notes = Path(folder) / "release-notes.md"
            notes.write_text(release_notes(data, sha, tag, published_platforms), encoding="utf-8")
            platform_label = " + ".join(published_platforms)
            gh("release", "create", tag, "--repo", data["repository"], "--target", sha, "--draft",
               "--title", f"{tag} · Aloka Lynx 原生 SDK ({platform_label})", "--notes-file", str(notes))
        for attempt in range(5):
            existing = release_info(data, tag)
            if existing is not None:
                break
            if attempt + 1 < 5:
                time.sleep(2)
    if existing is None:
        raise ValueError("创建或读取 Draft Release 失败")
    if not existing["draft"]:
        raise ValueError("该版本已经公开发布，禁止覆盖；请使用新版本")
    if existing.get("target_commitish") and existing["target_commitish"] != sha:
        raise ValueError("已有 Draft Release 指向另一提交，禁止覆盖")
    assert_remote_tag(tag, sha, allow_missing=True)
    uploaded = {asset["name"] for asset in existing["assets"]}
    expected = {path.name for path in output.iterdir()}
    if uploaded - expected:
        raise ValueError("已有 Draft 含清单外资产，禁止自动修改")
    with tempfile.TemporaryDirectory(prefix="native-release-existing-") as folder:
        for name in sorted(uploaded):
            gh("release", "download", tag, "--repo", data["repository"], "--pattern", name, "--dir", folder)
            if digest(Path(folder) / name) != digest(output / name):
                raise ValueError(f"Draft 已有不同字节资产：{name}；请使用新版本")
    missing = sorted(expected - uploaded)
    if missing:
        gh("release", "upload", tag, *(str(output / name) for name in missing), "--repo", data["repository"])


def safe_extract(archive, target):
    with zipfile.ZipFile(archive) as bundle:
        for item in bundle.infolist():
            path = PurePosixPath(item.filename)
            if path.is_absolute() or ".." in path.parts or "\\" in item.filename or (item.external_attr >> 16) & 0o170000 == 0o120000:
                raise ValueError("发布 ZIP 含越界路径或软链接")
        bundle.extractall(target)


def specs(output):
    data, sha, tag, published_platforms = verify_release(output)
    if "ios" not in published_platforms:
        print("本次发布不含 ios 平台，跳过 native-specs 更新")
        return
    branch = data["ios"]["specsBranch"]
    if branch != "native-specs":
        raise ValueError("只允许写 native-specs 分支")
    url = f"https://github.com/{data['repository']}.git"
    with tempfile.TemporaryDirectory(prefix="native-specs-") as folder:
        directory = Path(folder)
        command("git", "init", str(directory))
        command("git", "remote", "add", "origin", url, cwd=directory)
        remote = command("git", "ls-remote", "origin", f"refs/heads/{branch}", cwd=directory)
        if remote:
            command("git", "fetch", "--depth=1", "origin", f"refs/heads/{branch}", cwd=directory)
            command("git", "checkout", "-b", branch, "FETCH_HEAD", cwd=directory)
            tracked = command("git", "ls-files", cwd=directory).splitlines()
            if any(not name.startswith("Specs/") for name in tracked):
                raise ValueError("已有 native-specs 分支包含非 Specs 文件，拒绝自动修改")
        else:
            command("git", "checkout", "--orphan", branch, cwd=directory)
        with tempfile.TemporaryDirectory(prefix="native-specs-unpack-") as unpack:
            safe_extract(output / f"lynx-ios-specs-{data['version']}.zip", Path(unpack))
            for source in Path(unpack).rglob("*"):
                if not source.is_file():
                    continue
                relative = source.relative_to(unpack)
                if len(relative.parts) != 3 or not source.name.endswith(".podspec.json"):
                    raise ValueError("Specs ZIP 路径不符合 name/version/spec 结构")
                target = directory / "Specs" / relative
                if target.exists() and target.read_bytes() != source.read_bytes():
                    raise ValueError(f"已有不同版本描述：{relative}")
                target.parent.mkdir(parents=True, exist_ok=True)
                shutil.copyfile(source, target)
        command("git", "add", "--", "Specs", cwd=directory)
        changed = command("git", "diff", "--cached", "--name-only", cwd=directory)
        if changed:
            if any(not line.startswith("Specs/") for line in changed.splitlines()):
                raise ValueError("Specs 提交含许可范围外文件")
            command("git", "-c", "user.name=Codex GitHub Actions", "-c", "user.email=41898282+github-actions[bot]@users.noreply.github.com",
                    "commit", "-m", f"chore(release): 发布 iOS 原生 {data['version']} Specs",
                    "-m", f"同步四个自有模块与地图依赖描述。\n源码：{sha}\n发布tag：{tag}\n不修改main、运行时代码或已有不同版本。", cwd=directory)
            command("git", "-c", "credential.helper=!gh auth git-credential", "push", "origin", f"HEAD:refs/heads/{branch}", cwd=directory)


def _write_checksum_sidecars(path):
    raw = path.read_bytes()
    for algo in ("md5", "sha1", "sha256", "sha512"):
        h = hashlib.new(algo, raw).hexdigest()
        path.with_name(f"{path.name}.{algo}").write_text(h, encoding="utf-8")


def _merge_maven_metadata(existing_path, incoming_path):
    old_root = ET.parse(existing_path).getroot()
    new_root = ET.parse(incoming_path).getroot()
    old_versions = [el.text.strip() for el in old_root.findall("./versioning/versions/version") if el.text]
    new_versions = [el.text.strip() for el in new_root.findall("./versioning/versions/version") if el.text]
    merged = list(old_versions)
    for ver in new_versions:
        if ver not in merged:
            merged.append(ver)
    versioning = new_root.find("versioning")
    if versioning is None:
        versioning = ET.SubElement(new_root, "versioning")
    versions_el = versioning.find("versions")
    if versions_el is None:
        versions_el = ET.SubElement(versioning, "versions")
    versions_el.clear()
    for ver in merged:
        el = ET.SubElement(versions_el, "version")
        el.text = ver
    ET.indent(new_root, space="  ")
    existing_path.write_bytes(b'<?xml version="1.0" encoding="UTF-8"?>\n' + ET.tostring(new_root, encoding="utf-8") + b"\n")
    _write_checksum_sidecars(existing_path)


def maven_branch(output, from_published_tag=False):
    if from_published_tag:
        data, sha, tag, published_platforms = verify_published_tag_bundle(output)
    else:
        data, sha, tag, published_platforms = verify_release(output)
    if "android" not in published_platforms:
        print("本次发布不含 android 平台，跳过 native-maven 分支更新")
        return
    branch = data["android"].get("mavenBranch", "native-maven")
    if branch != "native-maven":
        raise ValueError("只允许写 native-maven 分支")
    group_root = data["android"]["groupId"].split(".")[0] + "/"
    url = f"https://github.com/{data['repository']}.git"
    with tempfile.TemporaryDirectory(prefix="native-maven-branch-") as folder:
        directory = Path(folder)
        command("git", "init", str(directory))
        command("git", "remote", "add", "origin", url, cwd=directory)
        remote = command("git", "ls-remote", "origin", f"refs/heads/{branch}", cwd=directory)
        if remote:
            command("git", "fetch", "--depth=1", "origin", f"refs/heads/{branch}", cwd=directory)
            command("git", "checkout", "-b", branch, "FETCH_HEAD", cwd=directory)
            tracked = command("git", "ls-files", cwd=directory).splitlines()
            if any(not name.startswith(group_root) for name in tracked):
                raise ValueError(f"已有 {branch} 分支包含非 {group_root} 文件，拒绝自动修改")
        else:
            command("git", "checkout", "--orphan", branch, cwd=directory)
        with tempfile.TemporaryDirectory(prefix="native-maven-unpack-") as unpack:
            safe_extract(output / f"lynx-android-maven-{data['version']}.zip", Path(unpack))
            metadata_files = []
            for source in sorted(Path(unpack).rglob("*")):
                if not source.is_file():
                    continue
                relative = source.relative_to(unpack)
                rel_posix = relative.as_posix()
                if not rel_posix.startswith(group_root):
                    raise ValueError(f"Maven ZIP 含越界路径：{rel_posix}")
                if len(relative.parts) == 4 and source.name == "maven-metadata.xml":
                    metadata_files.append((source, directory / relative))
                    continue
                if len(relative.parts) == 4 and source.name.startswith("maven-metadata.xml."):
                    continue
                target = directory / relative
                if target.exists() and target.read_bytes() != source.read_bytes():
                    raise ValueError(f"{branch} 已有不同字节文件：{rel_posix}")
                target.parent.mkdir(parents=True, exist_ok=True)
                shutil.copyfile(source, target)
            for source, target in metadata_files:
                target.parent.mkdir(parents=True, exist_ok=True)
                if target.exists():
                    _merge_maven_metadata(target, source)
                else:
                    shutil.copyfile(source, target)
                    _write_checksum_sidecars(target)
        command("git", "add", "--", group_root.rstrip("/"), cwd=directory)
        changed = command("git", "diff", "--cached", "--name-only", cwd=directory)
        if changed:
            if any(not line.startswith(group_root) for line in changed.splitlines()):
                raise ValueError("Maven 分支提交含许可范围外文件")
            command("git", "-c", "user.name=Codex GitHub Actions", "-c", "user.email=41898282+github-actions[bot]@users.noreply.github.com",
                    "commit", "-m", f"chore(release): 发布 Android 原生 {data['version']} 免 Token Maven 产物",
                    "-m", f"同步 {data['android']['groupId']} 全部模块及校验和。\n源码：{sha}\n发布tag：{tag}\n不修改main或已有不同版本。", cwd=directory)
            command("git", "-c", "credential.helper=!gh auth git-credential", "push", "origin", f"HEAD:refs/heads/{branch}", cwd=directory)


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, request, file, code, message, headers, new_url):
        return None


def maven_digest(opener, url, credential):
    current = url
    visited = set()
    for _ in range(6):
        parsed = urllib.parse.urlsplit(current)
        if parsed.scheme != "https" or not parsed.hostname or parsed.username or parsed.password or current in visited:
            raise ValueError("Maven 下载出现不合法或循环重定向")
        visited.add(current)
        # 只向Maven认证端点发送凭据，资产存储站点使用自身的签名URL。
        headers = {"Authorization": "Basic " + credential} if parsed.hostname == "maven.pkg.github.com" else {}
        try:
            with opener.open(urllib.request.Request(current, headers=headers), timeout=60) as response:
                result = hashlib.sha256()
                while block := response.read(65536):
                    result.update(block)
                return result.hexdigest()
        except urllib.error.HTTPError as error:
            if error.code not in (301, 302, 303, 307, 308):
                raise
            location = error.headers.get("Location")
            if not location:
                raise ValueError("Maven 重定向缺少下载地址") from None
            current = urllib.parse.urljoin(current, location)
    raise ValueError("Maven 重定向次数超过上限")


def maven_status(output, status_file, require_complete=False):
    data, sha, tag, published_platforms = verify_release(output)
    if "android" not in published_platforms:
        write_json(status_file, {"sourceSHA": sha, "tag": tag, "publishedPlatforms": published_platforms, "completeModules": []})
        if "GITHUB_OUTPUT" in os.environ:
            with open(os.environ["GITHUB_OUTPUT"], "a", encoding="utf-8") as stream:
                stream.write("tasks=\n")
        return
    credential = base64.b64encode((os.environ["GITHUB_ACTOR"] + ":" + os.environ["GH_TOKEN"]).encode()).decode()
    opener = urllib.request.build_opener(NoRedirect())
    complete = []
    max_attempts = 4 if require_complete else 1
    with tempfile.TemporaryDirectory(prefix="native-maven-") as folder:
        directory = Path(folder)
        safe_extract(output / f"lynx-android-maven-{data['version']}.zip", directory)
        for module, artifact in data["android"]["modules"].items():
            version_dir = directory / data["android"]["groupId"].replace(".", "/") / artifact / data["version"]
            files = [path for path in version_dir.iterdir() if path.is_file() and path.suffix in (".pom", ".module", ".aar", ".jar")]
            if not files:
                raise ValueError(f"缺少 Maven 版本文件：{artifact}")
            observed = []
            for path in files:
                url = f"https://maven.pkg.github.com/{data['repository']}/{path.relative_to(directory).as_posix()}"
                found = False
                for attempt in range(max_attempts):
                    try:
                        if maven_digest(opener, url, credential) != digest(path):
                            raise ValueError(f"Maven 已有不同字节版本：{artifact}/{path.name}；禁止覆盖")
                        found = True
                        break
                    except urllib.error.HTTPError as error:
                        if error.code != 404:
                            raise ValueError(f"Maven 读取失败（HTTP {error.code}），未上传") from None
                        if attempt + 1 < max_attempts:
                            time.sleep(3)
                observed.append(found)
            if any(observed) and not all(observed):
                raise ValueError(f"Maven {artifact} 已部分写入，须人工核对或使用新版本，禁止覆盖")
            if all(observed):
                complete.append(module)
    write_json(status_file, {"sourceSHA": sha, "tag": tag, "publishedPlatforms": published_platforms, "completeModules": complete})
    remaining = [name for name in data["android"]["modules"] if name not in complete]
    if require_complete:
        if remaining:
            raise ValueError(f"Maven 模块发布后复核未全部就绪：{', '.join(remaining)}")
        return
    if remaining:
        input_dir = ROOT / "dist/native/maven-input"
        if input_dir.exists() and any(input_dir.iterdir()):
            raise ValueError("Maven 发布输入目录必须为空")
        input_dir.mkdir(parents=True, exist_ok=True)
        safe_extract(output / f"lynx-android-maven-{data['version']}.zip", input_dir)
    if "GITHUB_OUTPUT" in os.environ:
        with open(os.environ["GITHUB_OUTPUT"], "a", encoding="utf-8") as stream:
            stream.write("tasks=" + " ".join(f":{name}:publishNativePublicationToGitHubPackagesRepository" for name in remaining) + "\n")


def finalize(output):
    data, sha, tag, _ = verify_release(output)
    remote = release_info(data, tag)
    if remote is None or not remote["draft"]:
        raise ValueError("只允许完成当前 Draft Release")
    if remote.get("target_commitish") and remote["target_commitish"] != sha:
        raise ValueError("Draft Release target_commitish 与构建源码不一致")
    if {asset["name"] for asset in remote["assets"]} != {path.name for path in output.iterdir()}:
        raise ValueError("Draft Release 资产数量不完整")
    # Draft可能在后续registry写入期间被修改，公开前重新核对实际远端字节。
    with tempfile.TemporaryDirectory(prefix="native-release-final-") as folder:
        for path in sorted(output.iterdir()):
            gh("release", "download", tag, "--repo", data["repository"], "--pattern", path.name, "--dir", folder)
            if digest(Path(folder) / path.name) != digest(path):
                raise ValueError(f"Draft 远端字节发生变化：{path.name}，未公开")
    assert_remote_tag(tag, sha, allow_missing=True)
    gh("release", "edit", tag, "--repo", data["repository"], "--draft=false")
    assert_remote_tag(tag, sha, allow_missing=False)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("command", choices=("assemble", "draft", "specs", "maven-branch", "maven-status", "finalize"))
    parser.add_argument("--assets", type=Path, required=True)
    parser.add_argument("--inputs", type=Path)
    parser.add_argument("--status-file", type=Path)
    parser.add_argument("--platforms", default="android,ios", help="发布目标平台：android,ios（默认）或 all")
    parser.add_argument("--require-complete", action="store_true", help="复核全部 Maven 模块均已生效")
    parser.add_argument("--from-published-tag", action="store_true", help="从已公开 Release 资产校验并补推独立分支")
    args = parser.parse_args()
    if args.command == "assemble":
        if args.inputs is None:
            parser.error("assemble 需要 --inputs")
        assemble(args.inputs, args.assets, args.platforms)
    elif args.command == "maven-status":
        if args.status_file is None:
            parser.error("maven-status 需要 --status-file")
        maven_status(args.assets, args.status_file, require_complete=args.require_complete)
    elif args.command == "maven-branch":
        maven_branch(args.assets, from_published_tag=args.from_published_tag)
    else:
        {"draft": draft, "specs": specs, "finalize": finalize}[args.command](args.assets)


if __name__ == "__main__":
    try:
        main()
    except (ValueError, OSError, KeyError, subprocess.CalledProcessError, urllib.error.URLError) as error:
        print(f"GitHub 原生发布失败：{error}", file=sys.stderr)
        sys.exit(1)
