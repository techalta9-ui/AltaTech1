import java.util.Properties
import java.io.File
plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}


// ---------- ხელმოწერა: მუდმივი Release Keystore ----------
// CI: გარემოს ცვლადები ANDROID_KEYSTORE_FILE + ANDROID_KEYSTORE_PASSWORD (GitHub Secrets-იდან).
// ლოკალურად: android/keystore.properties (storeFile=..., storePassword=...).
// ერთი და იგივე გასაღები აუცილებელია, რომ ძველ ვერსიაზე ახალი დაყენდეს (განახლება).
fun keystoreConfig(): Pair<File, String>? {
    val envFile = System.getenv("ANDROID_KEYSTORE_FILE")
    val envPass = System.getenv("ANDROID_KEYSTORE_PASSWORD")
    if (!envFile.isNullOrBlank() && !envPass.isNullOrBlank() && file(envFile).exists()) return file(envFile) to envPass
    val props = rootProject.file("keystore.properties")
    if (props.exists()) {
        val p = Properties().apply { props.inputStream().use { load(it) } }
        val f = p.getProperty("storeFile")?.let { file(it) }
        val pw = p.getProperty("storePassword")
        if (f != null && f.exists() && pw != null) return f to pw
    }
    return null
}
val releaseKeystore = keystoreConfig()

// ვერსია CI-დან: -PappVersionCode=N -PappVersionName=1.0.N
val appVersionCode = (findProperty("appVersionCode") as String?)?.toIntOrNull() ?: 1
val appVersionName = (findProperty("appVersionName") as String?) ?: "1.0.0"

android {
    namespace = "ge.altatech.kiosk.admin"
    compileSdk = 35

    defaultConfig {
        applicationId = "ge.altatech.kiosk.admin"
        minSdk = 21
        targetSdk = 35
        versionCode = appVersionCode
        versionName = appVersionName
    }

    signingConfigs {
        if (releaseKeystore != null) {
            create("release") {
                storeFile = releaseKeystore.first
                storePassword = releaseKeystore.second
                keyAlias = "altakiosk"
                keyPassword = releaseKeystore.second
            }
        }
    }
    buildFeatures { buildConfig = true }

    buildTypes {
        release {
            isMinifyEnabled = false
            signingConfig = if (releaseKeystore != null) signingConfigs.getByName("release")
                            else signingConfigs.getByName("debug")
        }
    }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions { jvmTarget = "17" }

    // UI — იგივე web/ საქაღალდე, რაც Windows Admin-ში
    sourceSets["main"].assets.srcDirs("../../admin/web")
}

dependencies {
    implementation("androidx.core:core-ktx:1.13.1")
    implementation("androidx.appcompat:appcompat:1.7.0")
    implementation("androidx.webkit:webkit:1.12.1")
}
