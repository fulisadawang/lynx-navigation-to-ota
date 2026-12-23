plugins {
    id("com.android.library")
    id("org.jetbrains.kotlin.android")
    id("maven-publish")
}

android {
    namespace = "com.example.lynxmap"
    compileSdk = 36

    defaultConfig {
        minSdk = 24
        consumerProguardFiles("consumer-rules.pro")
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions {
        jvmTarget = "17"
    }
    publishing {
        multipleVariants("native") {
            includeBuildTypeValues("debug", "release")
            withSourcesJar()
        }
    }
}

dependencies {
    compileOnly(project(":lynx-shell"))
    implementation("org.lynxsdk.lynx:lynx:4.3.0")
    implementation("org.lynxsdk.lynx:lynx-jssdk:4.3.0")
    // 与 iOS 11.2.100 能力线对齐；最终设备/模拟器 ABI 仍以高德分发包为准。
    implementation("com.amap.api:3dmap-location-search:11.2.100_loc11.2.100_sea9.8.1")
}
