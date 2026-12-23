plugins {
    id("java-platform")
    id("maven-publish")
}

javaPlatform {
    allowDependencies()
}

val alokaGroup = project.group.toString().takeIf { it.isNotBlank() && it != "unspecified" } ?: "com.aloka.lynx"
val alokaVersion = project.version.toString().takeIf { it.isNotBlank() && it != "unspecified" } ?: "1.2.0"

dependencies {
    constraints {
        api("$alokaGroup:lynx-shell-android:$alokaVersion")
        api("$alokaGroup:lynx-capacitor-android:$alokaVersion")
        api("$alokaGroup:lynx-map-android:$alokaVersion")
        api("$alokaGroup:lynx-debug-tool-android:$alokaVersion")

        api("org.lynxsdk.lynx:lynx:4.3.0")
        api("org.lynxsdk.lynx:lynx-jssdk:4.3.0")
        api("org.lynxsdk.lynx:lynx-trace:4.3.0")
        api("org.lynxsdk.lynx:primjs:4.3.0")
        api("org.lynxsdk.lynx:lynx-service-image:4.3.0")
        api("org.lynxsdk.lynx:lynx-service-log:4.3.0")
        api("org.lynxsdk.lynx:lynx-service-http:4.3.0")
        api("org.lynxsdk.lynx:lynx-devtool:4.3.0")
        api("org.lynxsdk.lynx:lynx-service-devtool:4.3.0")

        api("org.lynxsdk.lynx:xelement:4.3.0")
        api("org.lynxsdk.lynx:xelement-input:4.3.0")
        api("org.lynxsdk.lynx:xelement-overlay:4.3.0")
        api("org.lynxsdk.lynx:xelement-viewpager:4.3.0")
        api("org.lynxsdk.lynx:xelement-scroll-coordinator:4.3.0")
        api("org.lynxsdk.lynx:xelement-svg:4.3.0")
        api("org.lynxsdk.lynx:xelement-markdown:4.3.0")
        api("org.lynxsdk.lynx:xelement-refresh:4.3.0")
        api("org.lynxsdk.lynx:xelement-blur-view:4.3.0")
        api("org.lynxsdk.lynx:xelement-webview:4.3.0")
        api("org.lynxsdk.lynx:xelement-video:4.3.0")
    }
}
