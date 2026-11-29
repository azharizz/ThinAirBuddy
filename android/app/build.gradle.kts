plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.plugin.compose")
}
// google-services.json is never committed. Without it the app runs in DEMO mode (canned AI, no cloud),
// so it still builds, opens and runs the whole loop for testing.
if (file("google-services.json").exists()) apply(plugin = "com.google.gms.google-services")

android {
    namespace = "org.altitudetrekguard"
    compileSdk { version = release(37) { minorApiLevel = 2 } }
    defaultConfig {
        applicationId = "org.altitudetrekguard"
        minSdk = 26
        targetSdk = 36
        versionCode = 3
        versionName = "0.3.3"
    }
    // One source of truth: rules, prompts, schemas, fixtures and the demo pack are bundled from shared/.
    sourceSets["main"].assets.directories.add("../../shared")
    buildFeatures { compose = true; buildConfig = true }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    testOptions { unitTests.isReturnDefaultValues = true }
}

dependencies {
    implementation("org.jetbrains.kotlinx:kotlinx-serialization-json:1.9.0")
    implementation("org.jetbrains.kotlinx:kotlinx-coroutines-android:1.10.2")
    implementation("org.jetbrains.kotlinx:kotlinx-coroutines-play-services:1.10.2")
    testImplementation("org.jetbrains.kotlinx:kotlinx-coroutines-test:1.10.2")
    implementation(platform("com.google.firebase:firebase-bom:35.2.0"))
    implementation("com.google.firebase:firebase-ai:18.2.0")
    implementation("com.google.firebase:firebase-ai-ondevice:16.0.0-beta08")
    implementation("com.google.firebase:firebase-appcheck-playintegrity")
    implementation("com.google.firebase:firebase-appcheck-debug")
    implementation("com.google.firebase:firebase-firestore")
    implementation("com.google.firebase:firebase-auth")
    implementation("com.google.firebase:firebase-config")
    implementation(platform("androidx.compose:compose-bom:2026.11.01"))
    implementation("androidx.compose.material3:material3")
    implementation("androidx.compose.ui:ui")
    implementation("androidx.activity:activity-compose:1.13.0")
    // QR codes for pairing (follow link, join code), drawn offline. Apache-2.0.
    implementation("com.google.zxing:core:3.5.3")
    // Camera for scanning those QR codes (plan from the website, own phones' results). Apache-2.0.
    implementation("androidx.camera:camera-camera2:1.7.0")
    implementation("androidx.camera:camera-lifecycle:1.7.0")
    implementation("org.maplibre.gl:android-sdk:13.8.0")   // real map: OpenStreetMap (Protomaps .pmtiles), offline when saved
    implementation("com.caverock:androidsvg-aar:1.4")       // the web mascot SVGs (shared/ui/mascot), same moods on both apps
    testImplementation("junit:junit:4.13.2")
}

