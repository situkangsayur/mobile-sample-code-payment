plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
    id("org.jetbrains.kotlin.plugin.compose")
}

// URL backend. Demo lewat USB: adb reverse tcp:8787 tcp:8787 && adb reverse tcp:9797 tcp:9797
// Ganti saat build: ./gradlew installDebug -PBACKEND_URL=https://api.contoh.id
val backendUrl = (project.findProperty("BACKEND_URL") as String?) ?: "http://127.0.0.1:8787"

android {
    namespace = "com.rumayshoacademy.pay"
    compileSdk = 36
    defaultConfig {
        applicationId = "com.rumayshoacademy.pay.kotlin"
        minSdk = 24
        targetSdk = 36
        versionCode = 1
        versionName = "1.0.0"
        buildConfigField("String", "BACKEND_URL", "\"$backendUrl\"")
    }
    buildFeatures { compose = true; buildConfig = true }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
}
kotlin { jvmToolchain(17) }

dependencies {
    implementation(platform("androidx.compose:compose-bom:2025.10.01"))
    implementation("androidx.core:core-ktx:1.17.0")
    implementation("androidx.activity:activity-compose:1.11.0")
    implementation("androidx.lifecycle:lifecycle-viewmodel-compose:2.9.4")
    implementation("androidx.compose.ui:ui")
    implementation("androidx.compose.material3:material3")
    implementation("androidx.compose.material:material-icons-extended")
    implementation("com.squareup.okhttp3:okhttp:4.12.0")
    implementation("com.google.zxing:core:3.5.3") // render string QRIS menjadi gambar QR
    implementation("org.jetbrains.kotlinx:kotlinx-coroutines-android:1.10.2")
}
