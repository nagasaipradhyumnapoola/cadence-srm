plugins {
    id("com.android.application")
}

android {
    namespace = "in.edu.srmist.cadence"
    compileSdk = 34

    defaultConfig {
        applicationId = "in.edu.srmist.cadence"
        minSdk = 26
        targetSdk = 34
        versionCode = 8
        versionName = "1.4.2"
    }

    buildFeatures {
        buildConfig = true
    }

    buildTypes {
        debug {
            // The site on the computer that runs the emulator.
            buildConfigField("String", "BASE_URL", "\"http://10.0.2.2:3007\"")
            // Practice pages on that computer. Pass -PrealSrm to use the real site.
            buildConfigField("String", "SRM_URL", if (project.hasProperty("realSrm")) "\"https://academia.srmist.edu.in\"" else "\"http://10.0.2.2:3008\"")
        }
        release {
            buildConfigField("String", "BASE_URL", "\"https://web-mrud.vercel.app\"")
            buildConfigField("String", "SRM_URL", "\"https://academia.srmist.edu.in\"")
            isMinifyEnabled = false
            signingConfig = signingConfigs.getByName("debug")
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
}

dependencies {
    implementation("androidx.appcompat:appcompat:1.7.0")
    implementation("androidx.core:core:1.13.1")
    implementation("androidx.webkit:webkit:1.11.0")
    implementation("androidx.work:work-runtime:2.9.1")
    implementation("androidx.swiperefreshlayout:swiperefreshlayout:1.1.0")
    implementation("com.google.android.material:material:1.12.0")
}
