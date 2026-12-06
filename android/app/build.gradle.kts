plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}
// Firebase (notificaciones) solo se activa cuando está su archivo de configuración
if (file("google-services.json").exists()) apply(plugin = "com.google.gms.google-services")

android {
    // Mismo paquete que la app anterior: se instala encima, sin desinstalar nada
    namespace = "dev.pages.marcapaginapp.twa"
    compileSdk = 35

    defaultConfig {
        applicationId = "dev.pages.marcapaginapp.twa"
        minSdk = 24
        targetSdk = 35
        // La pone GitHub al compilar (número de compilación); la app anterior era la 1
        versionCode = (System.getenv("VERSION_CODE") ?: "2").toInt()
        versionName = System.getenv("VERSION_NAME") ?: "2.0"
    }

    // Firma con la misma clave de siempre (llega como secretos de GitHub, nunca está en el repositorio)
    val ks = System.getenv("KEYSTORE_FILE")
    signingConfigs {
        if (ks != null) create("release") {
            storeFile = file(ks)
            storePassword = System.getenv("KEYSTORE_PASSWORD")
            keyAlias = System.getenv("KEY_ALIAS")
            keyPassword = System.getenv("KEY_PASSWORD")
            // Las tres firmas: la clásica (v1) la exigen los instaladores de algunos móviles con Android 7–9
            // (si falta, dicen «App no instalada»); v2 y v3 las usan los Android modernos.
            enableV1Signing = true
            enableV2Signing = true
            enableV3Signing = true
        }
    }
    buildTypes {
        release {
            isMinifyEnabled = false
            signingConfig = if (ks != null) signingConfigs.getByName("release") else signingConfigs.getByName("debug")
        }
    }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions { jvmTarget = "17" }
    buildFeatures { buildConfig = true }
    lint {
        checkReleaseBuilds = false
        abortOnError = false
    }
}

dependencies {
    implementation("androidx.core:core-ktx:1.15.0")
    implementation("androidx.appcompat:appcompat:1.7.0")
    implementation("androidx.activity:activity-ktx:1.9.3")
    implementation("androidx.core:core-splashscreen:1.0.1")
    implementation("androidx.browser:browser:1.8.0")
    implementation(platform("com.google.firebase:firebase-bom:33.7.0"))
    implementation("com.google.firebase:firebase-messaging")
}
