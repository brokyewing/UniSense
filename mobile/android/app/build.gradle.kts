import java.util.Base64

plugins {
    id("com.android.application")
    // The Flutter Gradle Plugin must be applied after the Android and Kotlin Gradle plugins.
    id("dev.flutter.flutter-gradle-plugin")
}

// --- AdMob App ID (manifestte ${admobAppId}; SDK bunu açılışta ister) ---------------------
// Kaynak: gradle özelliği ya da ortam değişkeni ADMOB_APP_ID. Yalnız release varyantında
// kullanılır; debug/profile her zaman Google'ın örnek (test) App ID'sini alır.
// Release + ADS_ENABLED=true iken örnek kimlik kalırsa derleme HATA verir.
// Kaynak: developers.google.com/admob/flutter/quick-start (Android: APPLICATION_ID meta-data).
val sampleAdmobAppId = "ca-app-pub-3940256099942544~3347511713"

// `flutter build ... --dart-define(-from-file)` değerleri `dart-defines` özelliğiyle gelir
// (virgülle ayrılmış, base64 kodlu `ANAHTAR=değer` çiftleri).
fun dartDefine(name: String): String? {
    val encoded = project.findProperty("dart-defines") as String? ?: return null
    return encoded.split(",").firstNotNullOfOrNull { part ->
        try {
            val decoded = String(Base64.getDecoder().decode(part), Charsets.UTF_8)
            if (decoded.startsWith("$name=")) decoded.substringAfter("=") else null
        } catch (_: IllegalArgumentException) {
            null
        }
    }
}

val adsEnabled = dartDefine("ADS_ENABLED") == "true"
val configuredAdmobAppId = (System.getenv("ADMOB_APP_ID") ?: project.findProperty("ADMOB_APP_ID") as String?)
    ?.trim()
    ?.takeIf { it.isNotEmpty() }
// debug/profile: her zaman örnek kimlik (defaultConfig). release: yapılandırılmış kimlik, yoksa örnek.
val releaseAdmobAppId = configuredAdmobAppId ?: sampleAdmobAppId

// Denetim YÜRÜTME anında, yalnız release derleme zincirinde çalışır (yapılandırma anında değil):
// `assembleDebug` bu görevi çalıştırmaz; `assemble`/`bundleRelease`/`assembleRelease` çalıştırır.
val verifyReleaseAdmobAppId by tasks.registering {
    val configured = configuredAdmobAppId
    val resolved = releaseAdmobAppId
    val adsOn = adsEnabled
    val sample = sampleAdmobAppId
    doLast {
        if (configured != null && !Regex("^ca-app-pub-\\d{16}~\\d{10}$").matches(configured)) {
            throw GradleException("ADMOB_APP_ID biçimi geçersiz (beklenen: ca-app-pub-XXXXXXXXXXXXXXXX~YYYYYYYYYY).")
        }
        if (adsOn && resolved == sample) {
            throw GradleException(
                "ADS_ENABLED=true ile RELEASE derlemesi örnek AdMob App ID ($sample) ile yapılamaz. " +
                    "Gerçek kimliği ADMOB_APP_ID (ortam değişkeni ya da -PADMOB_APP_ID) ile verin."
            )
        }
    }
}
// Ad deseni: yalnız `preReleaseBuild` değil, ileride eklenecek flavor'ların
// `preFooReleaseBuild` adımları da denetimi çalıştırır (debug/profile hariç).
tasks.matching { it.name.startsWith("pre") && it.name.endsWith("ReleaseBuild") }
    .configureEach { dependsOn(verifyReleaseAdmobAppId) }

android {
    namespace = "tr.com.unisense.app"
    compileSdk = flutter.compileSdkVersion
    ndkVersion = flutter.ndkVersion

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    defaultConfig {
        applicationId = "tr.com.unisense.app"
        // You can update the following values to match your application needs.
        // For more information, see: https://flutter.dev/to/review-gradle-config.
        minSdk = maxOf(24, flutter.minSdkVersion)
        targetSdk = flutter.targetSdkVersion
        // Uses the version code from pubspec.yaml. When using split APKs, 1000 * ABI_VERSION
        // is added automatically by Flutter. (https://developer.android.com/studio/build/configure-apk-splits#configure-APK-versions)
        // You can force using the value of versionCode by specifying the `-P force-version-code-ignoring-abi=true`
        // flag during build.
        versionCode = flutter.versionCode
        versionName = flutter.versionName
        manifestPlaceholders["admobAppId"] = sampleAdmobAppId
    }

    buildTypes {
        release {
            manifestPlaceholders["admobAppId"] = releaseAdmobAppId
            // TODO: Add your own signing config for the release build.
            // Signing with the debug keys for now, so `flutter run --release` works.
            signingConfig = signingConfigs.getByName("debug")
        }
    }
}

kotlin {
    compilerOptions {
        jvmTarget = org.jetbrains.kotlin.gradle.dsl.JvmTarget.JVM_17
    }
}

flutter {
    source = "../.."
}
