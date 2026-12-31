import java.util.Properties

plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
    id("rust")
}

val tauriProperties = Properties().apply {
    val propFile = file("tauri.properties")
    if (propFile.exists()) {
        propFile.inputStream().use { load(it) }
    }
}

android {
    compileSdk = 35
    // Use the same pinned NDK as the Rust build; tools remain outside the source tree.
    ndkPath = System.getenv("NDK_HOME")
    ndkVersion = "30.0.16248370"
    namespace = "com.libretv.app"
    defaultConfig {
        // Some user-selected video sources still serve HLS over HTTP.
        manifestPlaceholders["usesCleartextTraffic"] = "true"
        applicationId = "com.libretv.app"
        minSdk = 24
        targetSdk = 35
        versionCode = tauriProperties.getProperty("tauri.android.versionCode", "1").toInt()
        versionName = tauriProperties.getProperty("tauri.android.versionName", "1.0")
    }
    // CI uses the existing certificate through environment variables, not tracked files.
    val signingPath = System.getenv("ANDROID_SIGNING_KEYSTORE_PATH")
    if (!signingPath.isNullOrBlank()) {
        signingConfigs.create("existingRelease") {
            storeFile = file(signingPath)
            storePassword = System.getenv("ANDROID_KEYSTORE_PASSWORD")
            keyAlias = System.getenv("ANDROID_KEY_ALIAS")
            keyPassword = System.getenv("ANDROID_KEY_PASSWORD")
        }
    }
    buildTypes {
        getByName("debug") {
            // A local preview can coexist with the signed app and its viewing history.
            if (System.getenv("KENNYS_ANDROID_PREVIEW") == "true") {
                applicationIdSuffix = ".preview"
                versionNameSuffix = "-preview"
                resValue("string", "app_name", "KennysVideo 体验版")
                resValue("string", "main_activity_title", "KennysVideo 体验版")
            }
            manifestPlaceholders["usesCleartextTraffic"] = "true"
            isDebuggable = true
            isJniDebuggable = System.getenv("KENNYS_ANDROID_KEEP_SYMBOLS") == "true"
            isMinifyEnabled = false
            if (System.getenv("KENNYS_ANDROID_KEEP_SYMBOLS") == "true") packaging {
                jniLibs.keepDebugSymbols.add("*/arm64-v8a/*.so")
                jniLibs.keepDebugSymbols.add("*/armeabi-v7a/*.so")
                jniLibs.keepDebugSymbols.add("*/x86/*.so")
                jniLibs.keepDebugSymbols.add("*/x86_64/*.so")
            }
        }
        getByName("release") {
            if (!signingPath.isNullOrBlank()) signingConfig = signingConfigs.getByName("existingRelease")
            isMinifyEnabled = true
            proguardFiles(
                *fileTree(".") { include("**/*.pro") }
                    .plus(getDefaultProguardFile("proguard-android-optimize.txt"))
                    .toList().toTypedArray()
            )
        }
    }
    kotlinOptions {
        jvmTarget = "1.8"
    }
    buildFeatures {
        buildConfig = true
    }
}

rust {
    rootDirRel = "../../../"
}

dependencies {
    implementation("androidx.webkit:webkit:1.6.1")
    implementation("androidx.appcompat:appcompat:1.6.1")
    implementation("com.google.android.material:material:1.8.0")
    testImplementation("junit:junit:4.13.2")
    androidTestImplementation("androidx.test.ext:junit:1.1.4")
    androidTestImplementation("androidx.test.espresso:espresso-core:3.5.0")
}

apply(from = "tauri.build.gradle.kts")
