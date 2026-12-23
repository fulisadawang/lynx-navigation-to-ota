pluginManagement {
    repositories {
        google()
        mavenCentral()
        gradlePluginPortal()
    }
}

dependencyResolutionManagement {
    repositoriesMode.set(RepositoriesMode.FAIL_ON_PROJECT_REPOS)
    repositories {
        google()
        mavenCentral()
    }
}

rootProject.name = "LynxAndroidShell"
include(":app")
include(":lynx-bom")
include(":lynx-shell")
include(":lynx-map")
include(":lynx-capacitor")
include(":lynx-debug-tool")
