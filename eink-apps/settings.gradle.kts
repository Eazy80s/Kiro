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

rootProject.name = "EinkApps"

// Gemeinsames Modul mit den geteilten E-Ink-Bausteinen (Ton, Lotos, Ring,
// Abschluss-Screen, KeepScreenOn).
include(":core")

// Apps (jede bleibt im eigenen Ordner, teilt aber :core).
include(":focus-timer")
project(":focus-timer").projectDir = file("focus-timer/app")

include(":breathing-timer")
project(":breathing-timer").projectDir = file("breathing-timer/app")

include(":todo")
project(":todo").projectDir = file("todo/app")

include(":kraft")
project(":kraft").projectDir = file("kraft/app")
