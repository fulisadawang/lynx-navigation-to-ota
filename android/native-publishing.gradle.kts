import groovy.json.JsonSlurper
import org.gradle.api.component.SoftwareComponentFactory
import org.gradle.api.publish.PublishingExtension
import org.gradle.api.publish.maven.MavenPublication
import org.gradle.api.publish.maven.tasks.GenerateMavenPom
import org.gradle.api.publish.maven.tasks.PublishToMavenRepository
import org.gradle.api.publish.tasks.GenerateModuleMetadata
import org.w3c.dom.Element
import java.io.File
import java.net.URI
import java.nio.file.Files
import java.nio.file.LinkOption
import java.security.MessageDigest
import java.util.Locale
import javax.inject.Inject
import javax.xml.parsers.DocumentBuilderFactory

abstract class NativeStagedPublishingServices {
    @get:Inject
    abstract val componentFactory: SoftwareComponentFactory
}

data class NativeStagedArtifact(val file: File, val classifier: String, val extension: String)
data class NativeStagedPublication(val artifacts: List<NativeStagedArtifact>, val pom: File, val metadata: File)

fun requiredText(value: Any?, field: String): String =
    (value as? String)?.takeIf { it.isNotBlank() }
        ?: error("native-release.json 的 $field 必须是非空字符串")

fun stagedFile(directory: File, relativePath: String): File {
    val root = directory.toPath().toRealPath()
    val path = root.resolve(relativePath).normalize()
    require(path.startsWith(root)) { "Staging 文件路径超出已声明 Maven 根目录" }
    var parent = path
    while (parent != root) {
        require(!Files.isSymbolicLink(parent)) { "Staging 文件路径禁止符号链接：$relativePath" }
        parent = parent.parent
    }
    require(Files.isRegularFile(path, LinkOption.NOFOLLOW_LINKS) && Files.size(path) > 0) {
        "Staging 缺少非空文件：$relativePath"
    }
    return path.toFile()
}

fun stagedHashes(file: File): Map<String, String> {
    val algorithms = mapOf("sha256" to "SHA-256", "sha512" to "SHA-512", "sha1" to "SHA-1", "md5" to "MD5")
    val digests = algorithms.mapValues { MessageDigest.getInstance(it.value) }
    file.inputStream().use { input ->
        val block = ByteArray(64 * 1024)
        while (true) {
            val count = input.read(block)
            if (count < 0) break
            digests.values.forEach { it.update(block, 0, count) }
        }
    }
    return digests.mapValues { it.value.digest().joinToString("") { byte -> "%02x".format(byte.toInt() and 0xff) } }
}

fun verifySidecarHashes(file: File) {
    val actual = stagedHashes(file)
    for ((algorithm, digest) in actual) {
        val sidecar = File(file.parentFile, "${file.name}.$algorithm")
        if (sidecar.exists()) {
            require(!Files.isSymbolicLink(sidecar.toPath()) && sidecar.isFile) {
                "Staging 校验和 sidecar 不合法：${sidecar.name}"
            }
            val declared = sidecar.readText().trim().lowercase(Locale.ROOT)
            require(declared == digest) {
                "Staging ${sidecar.name} 哈希与文件实际内容不一致"
            }
        }
    }
}

fun readStagedPublication(
    directory: File,
    group: String,
    artifact: String,
    version: String,
    debugOnly: Boolean,
    isBom: Boolean = false,
): NativeStagedPublication {
    val versionPath = "${group.replace('.', '/')}/$artifact/$version"
    val prefix = "$artifact-$version"
    val pom = stagedFile(directory, "$versionPath/$prefix.pom")
    val metadata = stagedFile(directory, "$versionPath/$prefix.module")
    verifySidecarHashes(pom)
    verifySidecarHashes(metadata)

    val xml = DocumentBuilderFactory.newInstance().apply {
        isNamespaceAware = true
        setFeature("http://apache.org/xml/features/disallow-doctype-decl", true)
        setAttribute("http://javax.xml.XMLConstants/property/accessExternalDTD", "")
        setAttribute("http://javax.xml.XMLConstants/property/accessExternalSchema", "")
    }.newDocumentBuilder().parse(pom).documentElement
    require(xml.localName == "project") { "Staging POM 根元素必须为 project" }
    val pomCoordinates = mutableMapOf<String, String>()
    for (index in 0 until xml.childNodes.length) {
        val child = xml.childNodes.item(index) as? Element ?: continue
        if (child.localName in setOf("groupId", "artifactId", "version", "packaging")) {
            require(pomCoordinates.put(child.localName, child.textContent.trim()) == null) {
                "Staging POM 字段重复：${child.localName}"
            }
        }
    }
    require(pomCoordinates["groupId"] == group && pomCoordinates["artifactId"] == artifact && pomCoordinates["version"] == version) {
        "Staging POM 坐标与 native-release.json 不一致：$artifact:$version"
    }

    val module = JsonSlurper().parse(metadata) as? Map<*, *> ?: error("Staging .module 必须为对象")
    val component = module["component"] as? Map<*, *> ?: error("Staging .module 缺少 component")
    require(component["group"] == group && component["module"] == artifact && component["version"] == version) {
        "Staging .module 坐标与 native-release.json 不一致：$artifact:$version"
    }
    val variants = module["variants"] as? List<*> ?: error("Staging .module 缺少 variants")
    require(variants.isNotEmpty()) { "Staging .module variants 不能为空：$artifact:$version" }

    val versionDirectory = pom.parentFile
    val versionFiles = versionDirectory.listFiles() ?: error("Staging 版本目录无法读取：$artifact:$version")

    if (isBom) {
        require(pomCoordinates["packaging"] == "pom") {
            "BOM Staging POM packaging 必须为 pom：$artifact:$version"
        }
        for (rawVariant in variants) {
            val variant = rawVariant as? Map<*, *> ?: error("Staging BOM .module variant 必须为对象")
            val files = variant["files"] as? List<*>
            require(files == null || files.isEmpty()) {
                "BOM Staging .module 不应声明二进制 files：$artifact:$version"
            }
        }
        val declaredNames = setOf(pom.name, metadata.name)
        versionFiles.filter { it.extension in setOf("aar", "jar", "pom", "module") }.forEach {
            require(it.name in declaredNames) { "BOM Staging 版本目录包含未声明 artifact：${it.name}" }
        }
        return NativeStagedPublication(emptyList(), pom, metadata)
    }

    val artifacts = linkedMapOf<String, NativeStagedArtifact>()
    val hashes = mutableMapOf<String, Map<String, String>>()
    val pattern = Regex("${Regex.escape(prefix)}-(debug|release)(-sources)?\\.(aar|jar)")
    for (rawVariant in variants) {
        val variant = rawVariant as? Map<*, *> ?: error("Staging .module variant 必须为对象")
        val files = variant["files"] as? List<*> ?: error("Staging .module variant 缺少 files")
        for (rawFile in files) {
            val declared = rawFile as? Map<*, *> ?: error("Staging .module file 必须为对象")
            val url = declared["url"] as? String ?: error("Staging .module file 缺少 url")
            val match = pattern.matchEntire(url) ?: error("Staging artifact 文件名不属于已声明坐标：$url")
            val buildType = match.groupValues[1]
            val sources = match.groupValues[2].isNotEmpty()
            val extension = match.groupValues[3]
            require((sources && extension == "jar") || (!sources && extension == "aar")) { "Staging artifact 类型与 classifier 不一致：$url" }
            require(!debugOnly || buildType == "debug") { "DebugTool Staging 禁止包含 release artifact" }
            if (!sources) {
                val attributes = variant["attributes"] as? Map<*, *> ?: error("Staging AAR variant 缺少 attributes")
                require(attributes["com.android.build.api.attributes.BuildTypeAttr"] == buildType) { "Staging AAR variant 的 BuildTypeAttr 与文件名不一致" }
            }
            val file = stagedFile(directory, "$versionPath/$url")
            val size = (declared["size"] as? Number)?.toString()?.toLongOrNull()
            require(size == file.length()) { "Staging artifact 大小与 .module 不一致：$url" }
            val digest = hashes.getOrPut(url) { stagedHashes(file) }
            require((declared["sha256"] as? String)?.matches(Regex("[0-9a-fA-F]{64}")) == true) { "Staging artifact 缺少合法 sha256：$url" }
            for ((algorithm, actual) in digest) {
                if (declared[algorithm] != null) {
                    require((declared[algorithm] as? String)?.lowercase(Locale.ROOT) == actual) { "Staging artifact $algorithm 与 .module 不一致：$url" }
                }
            }
            artifacts[url] = NativeStagedArtifact(file, "$buildType${if (sources) "-sources" else ""}", extension)
        }
    }
    val buildTypes = if (debugOnly) listOf("debug") else listOf("debug", "release")
    val expected = buildTypes.flatMap { listOf("$prefix-$it.aar", "$prefix-$it-sources.jar") }.toSet()
    require(artifacts.keys == expected) { "Staging AAR/sources 集合不完整或存在未声明 artifact：$artifact:$version" }
    val declaredNames = expected + setOf(pom.name, metadata.name)
    versionFiles.filter { it.extension in setOf("aar", "jar", "pom", "module") }.forEach {
        require(it.name in declaredNames) { "Staging 版本目录包含其它 artifact：${it.name}" }
    }
    return NativeStagedPublication(artifacts.values.toList(), pom, metadata)
}

val release = JsonSlurper().parse(rootProject.file("../native-release.json")) as? Map<*, *>
    ?: error("native-release.json 必须为对象")
val androidRelease = release["android"] as? Map<*, *>
    ?: error("native-release.json 缺少 android 配置")
val nativeModules = androidRelease["modules"] as? Map<*, *>
    ?: error("native-release.json 缺少 android.modules 配置")
val nativeVersion = requiredText(release["version"], "version")
val nativeGroup = requiredText(androidRelease["groupId"], "android.groupId")
val repositoryPath = providers.environmentVariable("GITHUB_REPOSITORY")
    .orElse(requiredText(release["repository"], "repository")).get()
require(Regex("[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+").matches(repositoryPath)) {
    "GITHUB_REPOSITORY/native-release.json repository 必须为 owner/repository"
}
val repositoryUrl = "https://github.com/$repositoryPath"
val githubPackagesUrl = "https://maven.pkg.github.com/${repositoryPath.lowercase(Locale.ROOT)}"
val githubUsername = providers.environmentVariable("GITHUB_USERNAME")
    .orElse(providers.environmentVariable("GITHUB_ACTOR"))
val githubToken = providers.environmentVariable("GITHUB_TOKEN")

val alokaMavenUrl = providers.environmentVariable("ALOKA_MAVEN_URL")
val alokaMavenUsername = providers.environmentVariable("ALOKA_MAVEN_USERNAME")
val alokaMavenPassword = providers.environmentVariable("ALOKA_MAVEN_PASSWORD")

val stagingDirectory = rootProject.layout.projectDirectory.dir("../dist/native/android/maven")
val modulePaths = nativeModules.keys.map { key ->
    val moduleName = requiredText(key, "android.modules key")
    ":$moduleName"
}
require(modulePaths.isNotEmpty()) { "native-release.json 的 android.modules 不能为空" }

val stagedInput = providers.environmentVariable("NATIVE_MAVEN_INPUT").orNull?.let {
    require(it.isNotBlank()) { "NATIVE_MAVEN_INPUT 不能为空" }
    File(it).also { directory -> require(directory.isDirectory) { "NATIVE_MAVEN_INPUT 必须指向完整 Maven 目录" } }
}
if (stagedInput != null) {
    val allowed = modulePaths.flatMap { path ->
        listOf(
            "$path:publishNativePublicationToGitHubPackagesRepository",
            "$path:publishNativePublicationToAlokaCustomMavenRepository",
        )
    }.toSet() + setOf(
        ":publishNativeAndroidToGitHubPackages",
        ":publishNativeAndroidToAlokaCustomMaven",
    )
    val requested = gradle.startParameter.taskNames.map { if (it.startsWith(":")) it else ":$it" }
    require(requested.isNotEmpty() && requested.all { it in allowed }) {
        "NATIVE_MAVEN_INPUT 只允许显式远程发布任务（GitHubPackages 或 AlokaCustomMaven）"
    }
}

// 只在远程发布任务执行时要求凭据，本地 Staging 与普通构建不读取凭据文件。
val validateGitHubPublishingCredentials = tasks.register("validateGitHubPublishingCredentials") {
    group = "publishing"
    description = "确认 GitHub Packages 发布所需环境变量已提供"
    doLast {
        check(!githubUsername.orNull.isNullOrBlank()) {
            "GitHub Packages 发布缺少 GITHUB_USERNAME 或 GITHUB_ACTOR"
        }
        check(!githubToken.orNull.isNullOrBlank()) {
            "GitHub Packages 发布缺少 GITHUB_TOKEN"
        }
    }
}

val validateAlokaCustomMavenConfiguration = tasks.register("validateAlokaCustomMavenConfiguration") {
    group = "publishing"
    description = "确认 AlokaCustomMaven 发布所需 ALOKA_MAVEN_URL 环境变量已提供"
    doLast {
        val rawUrl = alokaMavenUrl.orNull?.trim().orEmpty()
        check(rawUrl.isNotBlank()) {
            "AlokaCustomMaven 发布缺少 ALOKA_MAVEN_URL（例如 Maven Central / Nexus / 私有 Maven 仓库地址）"
        }
        val scheme = runCatching { URI.create(rawUrl).scheme?.lowercase(Locale.ROOT) }.getOrNull()
        check(scheme in setOf("https", "http", "file")) {
            "ALOKA_MAVEN_URL 必须为合法 https://、http:// 或 file:// URI：$rawUrl"
        }
    }
}

subprojects {
    if (path !in modulePaths) return@subprojects
    val nativeModuleName = name
    val nativeArtifact = requiredText(nativeModules[nativeModuleName], "android.modules.$nativeModuleName")
    group = nativeGroup
    version = nativeVersion
    pluginManager.withPlugin("maven-publish") {
        extensions.configure<PublishingExtension> {
            publications.register<MavenPublication>("native") {
                groupId = nativeGroup
                artifactId = nativeArtifact
                version = nativeVersion
                pom {
                    name.set(nativeArtifact)
                    description.set(
                        if (nativeModuleName == "lynx-bom") {
                            "Aloka Lynx Android SDK Bill of Materials (BOM)"
                        } else {
                            "$nativeModuleName Android 原生模块 ($nativeGroup)"
                        }
                    )
                    url.set(repositoryUrl)
                    scm {
                        url.set(repositoryUrl)
                        connection.set("scm:git:$repositoryUrl.git")
                    }
                }
                // AGP 在项目配置结束后才提供 multipleVariants 对应的组件；java-platform 提供 javaPlatform 组件。
                afterEvaluate {
                    val isBom = pluginManager.hasPlugin("java-platform") || nativeModuleName == "lynx-bom"
                    if (stagedInput == null) {
                        from(components[if (isBom) "javaPlatform" else "native"])
                    } else {
                        val staged = readStagedPublication(
                            directory = stagedInput,
                            group = nativeGroup,
                            artifact = nativeArtifact,
                            version = nativeVersion,
                            debugOnly = nativeModuleName == "lynx-debug-tool",
                            isBom = isBom,
                        )
                        // 空组件没有原 AAR 构建依赖；变体与约束信息保留在已验收的 .pom/.module 字节中。
                        val services = objects.newInstance(NativeStagedPublishingServices::class.java)
                        val marker = services.componentFactory.adhoc("nativeStagedInput")
                        components.add(marker)
                        from(marker)
                        if (staged.artifacts.isNotEmpty()) {
                            setArtifacts(staged.artifacts.map { mapOf("source" to it.file, "classifier" to it.classifier, "extension" to it.extension) })
                        } else {
                            setArtifacts(emptyList<Any>())
                        }
                        tasks.named<GenerateMavenPom>("generatePomFileForNativePublication") {
                            destination = staged.pom
                            actions.clear()
                            setDependsOn(emptyList<Any>())
                            enabled = true
                        }
                        tasks.named<GenerateModuleMetadata>("generateMetadataFileForNativePublication") {
                            outputFile.set(staged.metadata)
                            actions.clear()
                            setDependsOn(emptyList<Any>())
                            enabled = true
                        }
                    }
                }
            }
            repositories {
                maven {
                    name = "Staging"
                    url = stagingDirectory.asFile.toURI()
                }
                maven {
                    name = "GitHubPackages"
                    url = uri(githubPackagesUrl)
                    credentials {
                        username = githubUsername.orNull
                        password = githubToken.orNull
                    }
                }
                maven {
                    name = "AlokaCustomMaven"
                    val customUrl = alokaMavenUrl.orNull?.trim()?.takeIf { it.isNotBlank() }
                        ?: "https://maven.aloka.invalid/unconfigured"
                    url = uri(customUrl)
                    if (customUrl.startsWith("http://", ignoreCase = true)) {
                        isAllowInsecureProtocol = true
                    }
                    val customUser = alokaMavenUsername.orNull?.takeIf { it.isNotBlank() }
                    val customPass = alokaMavenPassword.orNull?.takeIf { it.isNotBlank() }
                    if (customUser != null || customPass != null) {
                        credentials {
                            username = customUser
                            password = customPass
                        }
                    }
                }
            }
        }
        tasks.withType<PublishToMavenRepository>().configureEach {
            if (name.endsWith("ToGitHubPackagesRepository")) {
                dependsOn(validateGitHubPublishingCredentials)
            }
            if (name.endsWith("ToAlokaCustomMavenRepository")) {
                dependsOn(validateAlokaCustomMavenConfiguration)
            }
        }
    }
}

tasks.register("publishNativeAndroidToStaging") {
    group = "publishing"
    description = "将全部 Android 原生模块（含 BOM）及变体元数据发布到本地 Staging Maven"
    dependsOn(modulePaths.map { "$it:publishNativePublicationToStagingRepository" })
}

tasks.register("publishNativeAndroidToGitHubPackages") {
    group = "publishing"
    description = "将全部 Android 原生模块（含 BOM）及变体元数据发布到 GitHub Packages"
    dependsOn(modulePaths.map { "$it:publishNativePublicationToGitHubPackagesRepository" })
}

tasks.register("publishNativeAndroidToAlokaCustomMaven") {
    group = "publishing"
    description = "将全部 Android 原生模块（含 BOM）及变体元数据发布到自定义标准 Maven 源（ALOKA_MAVEN_URL）"
    dependsOn(modulePaths.map { "$it:publishNativePublicationToAlokaCustomMavenRepository" })
}
