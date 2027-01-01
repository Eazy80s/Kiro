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

rootProject.name = "LcdApps"

// Eigenständiges Projekt, getrennt von den E-Ink-Apps: diese Spielerei ist für
// ein Tastentelefon (Dumber Mini) im Nokia-LCD-Look gedacht, nicht fürs E-Ink.
include(":stopwatch")
project(":stopwatch").projectDir = file("stopwatch/app")
