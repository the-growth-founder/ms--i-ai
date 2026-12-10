import fs from 'fs';
import path from 'path';

const rootDir = process.cwd();
const androidDir = path.join(rootDir, 'android');
const nativeSrcDir = path.join(rootDir, 'android-native');

if (!fs.existsSync(androidDir)) {
  console.error('Error: android/ directory not found. Run `npx cap add android` first.');
  process.exit(1);
}

// 1. Write android/local.properties explicitly so Gradle always finds Android SDK
const sdkRoot =
  process.env.ANDROID_HOME ||
  process.env.ANDROID_SDK_ROOT ||
  '/usr/local/lib/android/sdk';
if (fs.existsSync(sdkRoot)) {
  const escapedSdk = sdkRoot.replace(/\\/g, '\\\\');
  fs.writeFileSync(
    path.join(androidDir, 'local.properties'),
    `sdk.dir=${escapedSdk}\n`,
    'utf8'
  );
  console.log(`Configured android/local.properties -> sdk.dir=${sdkRoot}`);
}

// 2. Enable Kotlin plugin in android/build.gradle (root Gradle)
const rootGradlePath = path.join(androidDir, 'build.gradle');
if (fs.existsSync(rootGradlePath)) {
  let rootGradle = fs.readFileSync(rootGradlePath, 'utf8');
  if (!rootGradle.includes('kotlin-gradle-plugin')) {
    rootGradle = rootGradle.replace(
      /dependencies\s*\{/,
      `dependencies {\n        classpath "org.jetbrains.kotlin:kotlin-gradle-plugin:2.0.21"`
    );
    fs.writeFileSync(rootGradlePath, rootGradle, 'utf8');
    console.log('Enabled Kotlin 2.0.21 gradle plugin in android/build.gradle.');
  }
}

// 3. Configure android/app/build.gradle (Kotlin, JDK 21, Version, Native Dependencies)
const appGradlePath = path.join(androidDir, 'app/build.gradle');
const versionCode = process.env.APP_VERSION_CODE || '10001';
const versionName = process.env.APP_VERSION_NAME || '1.1';

if (fs.existsSync(appGradlePath)) {
  let gradle = fs.readFileSync(appGradlePath, 'utf8');

  // Apply kotlin-android plugin right after com.android.application
  if (!gradle.includes('kotlin-android')) {
    gradle = gradle.replace(
      /apply\s+plugin:\s*['"]com\.android\.application['"]/,
      `apply plugin: 'com.android.application'\napply plugin: 'kotlin-android'`
    );
  }

  // Update versionCode and versionName
  if (/versionCode\s+\d+/.test(gradle)) {
    gradle = gradle.replace(/versionCode\s+\d+/, `versionCode ${versionCode}`);
  } else {
    gradle = gradle.replace(
      /defaultConfig\s*\{/,
      `defaultConfig {\n        versionCode ${versionCode}`
    );
  }

  if (/versionName\s+"[^"]*"/.test(gradle)) {
    gradle = gradle.replace(
      /versionName\s+"[^"]*"/,
      `versionName "${versionName}"`
    );
  } else {
    gradle = gradle.replace(
      /defaultConfig\s*\{/,
      `defaultConfig {\n        versionName "${versionName}"`
    );
  }

  // Add JDK 21 compileOptions & kotlinOptions inside android { }
  if (!gradle.includes('kotlinOptions')) {
    gradle = gradle.replace(
      /android\s*\{/,
      `android {\n    compileOptions {\n        sourceCompatibility JavaVersion.VERSION_21\n        targetCompatibility JavaVersion.VERSION_21\n    }\n    kotlinOptions {\n        jvmTarget = '21'\n    }`
    );
  }

  // Add native Android dependencies (WebViewAssetLoader, OkHttp, Biometric, KTX — zero Google Ads/Analytics/ML Kit telemetry)
  const nativeDeps = [
    '    implementation "androidx.webkit:webkit:1.12.1"',
    '    implementation "com.squareup.okhttp3:okhttp:4.12.0"',
    '    implementation "androidx.biometric:biometric:1.1.0"',
    '    implementation "androidx.core:core-ktx:1.15.0"',
    '    implementation "androidx.activity:activity-ktx:1.9.3"',
    '    implementation "androidx.appcompat:appcompat:1.7.0"',
  ];

  const missingDeps = nativeDeps.filter((dep) => {
    const pkgKey = dep.match(/"([^:]+:[^:]+):/)?.[1] || dep;
    return !gradle.includes(pkgKey);
  });

  if (missingDeps.length > 0) {
    gradle = gradle.replace(
      /dependencies\s*\{/,
      `dependencies {\n${missingDeps.join('\n')}`
    );
  }

  fs.writeFileSync(appGradlePath, gradle, 'utf8');
  console.log(
    `Configured android/app/build.gradle -> Kotlin + Native deps + versionName=${versionName}, versionCode=${versionCode}`
  );
}

// 4. Install Kotlin sources (MainActivity.kt, MSNativeBridge.kt, KeepAliveService.kt, Receivers)
const appJavaDir = path.join(androidDir, 'app/src/main/java/com/msai/app');
const kotlinSrcDir = path.join(nativeSrcDir, 'kotlin');
if (fs.existsSync(kotlinSrcDir)) {
  fs.mkdirSync(appJavaDir, { recursive: true });
  // Remove Capacitor's Java MainActivity so it does not collide with MainActivity.kt
  const oldJavaMain = path.join(appJavaDir, 'MainActivity.java');
  if (fs.existsSync(oldJavaMain)) {
    fs.unlinkSync(oldJavaMain);
  }
  for (const file of fs.readdirSync(kotlinSrcDir)) {
    if (file.endsWith('.kt')) {
      fs.copyFileSync(path.join(kotlinSrcDir, file), path.join(appJavaDir, file));
    }
  }
  console.log('Installed Kotlin native bridge & MainActivity into com.msai.app.');
}

// 5. Install shortcuts.xml, shortcut strings & camera FileProvider path
const resDir = path.join(androidDir, 'app/src/main/res');
const shortcutsSrc = path.join(nativeSrcDir, 'res/xml/shortcuts.xml');
if (fs.existsSync(shortcutsSrc)) {
  const xmlDir = path.join(resDir, 'xml');
  fs.mkdirSync(xmlDir, { recursive: true });
  fs.copyFileSync(shortcutsSrc, path.join(xmlDir, 'shortcuts.xml'));

  const valuesDir = path.join(resDir, 'values');
  fs.mkdirSync(valuesDir, { recursive: true });
  fs.writeFileSync(
    path.join(valuesDir, 'msai_shortcuts_strings.xml'),
    `<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <string name="shortcut_new_chat">New Chat</string>\n    <string name="shortcut_live_voice">Live Voice</string>\n    <string name="shortcut_daily_brief">Daily Brief</string>\n</resources>\n`,
    'utf8'
  );

  // Create guaranteed AppCompat NoActionBar theme (prevents Theme.SplashScreen crash on AppCompatActivity!)
  fs.writeFileSync(
    path.join(valuesDir, 'msai_theme.xml'),
    `<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <style name="Theme.MSAi" parent="Theme.AppCompat.DayNight.NoActionBar">\n        <item name="android:windowBackground">#161617</item>\n        <item name="android:statusBarColor">#161617</item>\n        <item name="android:navigationBarColor">#161617</item>\n    </style>\n</resources>\n`,
    'utf8'
  );

  // Ensure FileProvider supports external-files-path & cache-path for camera capture
  const filePathsXml = path.join(xmlDir, 'file_paths.xml');
  if (fs.existsSync(filePathsXml)) {
    let fp = fs.readFileSync(filePathsXml, 'utf8');
    if (!fp.includes('external-files-path')) {
      fp = fp.replace(
        '</paths>',
        '    <external-files-path name="msai_external_files" path="." />\n    <cache-path name="msai_cache" path="." />\n</paths>'
      );
      fs.writeFileSync(filePathsXml, fp, 'utf8');
    }
  }
  console.log('Installed Theme.MSAi, Android launcher shortcuts & FileProvider paths.');
}

// Install monochrome notification drawables (ic_stat_msai.xml, etc.)
const drawableSrcDir = path.join(nativeSrcDir, 'res/drawable');
if (fs.existsSync(drawableSrcDir)) {
  const drawableDestDir = path.join(resDir, 'drawable');
  fs.mkdirSync(drawableDestDir, { recursive: true });
  for (const file of fs.readdirSync(drawableSrcDir)) {
    fs.copyFileSync(path.join(drawableSrcDir, file), path.join(drawableDestDir, file));
  }
  console.log('Installed MS-@i notification drawables.');
}

// Keep @JavascriptInterface methods safe from R8/ProGuard stripping
const proguardPath = path.join(androidDir, 'app/proguard-rules.pro');
if (fs.existsSync(proguardPath)) {
  let pg = fs.readFileSync(proguardPath, 'utf8');
  if (!pg.includes('MSNativeBridge')) {
    pg += `\n-keepattributes *Annotation*\n-keepclassmembers class com.msai.app.MSNativeBridge {\n    @android.webkit.JavascriptInterface <methods>;\n}\n`;
    fs.writeFileSync(proguardPath, pg, 'utf8');
  }
}

// 6. Configure AndroidManifest.xml (Theme.MSAi, Permissions, TTS/STT Queries, Intents, Shortcuts, Service, Receivers)
const manifestPath = path.join(androidDir, 'app/src/main/AndroidManifest.xml');
if (fs.existsSync(manifestPath)) {
  let xml = fs.readFileSync(manifestPath, 'utf8');

  // CRITICAL: Replace Capacitor's Theme.SplashScreen launch theme with AppCompat Theme.MSAi
  // so MainActivity (AppCompatActivity) NEVER crashes with IllegalStateException on launch!
  if (xml.includes('@style/AppTheme.NoActionBarLaunch')) {
    xml = xml.replace(/@style\/AppTheme\.NoActionBarLaunch/g, '@style/Theme.MSAi');
  } else if (!xml.includes('@style/Theme.MSAi')) {
    xml = xml.replace(
      /(<activity\b[^>]*MainActivity[^>]*)(>)/,
      '$1 android:theme="@style/Theme.MSAi"$2'
    );
  }

  if (!xml.includes('xmlns:tools=')) {
    xml = xml.replace('<manifest', '<manifest xmlns:tools="http://schemas.android.com/tools"');
  }

  const perms = [
    'android.permission.INTERNET',
    'android.permission.ACCESS_NETWORK_STATE',
    'android.permission.RECORD_AUDIO',
    'android.permission.MODIFY_AUDIO_SETTINGS',
    'android.permission.CAMERA',
    'android.permission.POST_NOTIFICATIONS',
    'android.permission.FOREGROUND_SERVICE',
    'android.permission.FOREGROUND_SERVICE_DATA_SYNC',
    'android.permission.SCHEDULE_EXACT_ALARM',
    'android.permission.USE_EXACT_ALARM',
    'android.permission.WAKE_LOCK',
    'android.permission.RECEIVE_BOOT_COMPLETED',
  ];
  const missingPerms = perms
    .filter((p) => !xml.includes(p))
    .map((p) => `    <uses-permission android:name="${p}" />`)
    .join('\n');

  if (missingPerms) {
    xml = xml.replace('<application', `${missingPerms}\n    <application`);
  }

  // Explicitly block any transitive Google Ads AD_ID permission
  if (!xml.includes('com.google.android.gms.permission.AD_ID')) {
    xml = xml.replace(
      '<application',
      '    <uses-permission android:name="com.google.android.gms.permission.AD_ID" tools:node="remove" />\n    <application'
    );
  }

  // Android 11+ package visibility queries for TextToSpeech & SpeechRecognizer
  if (!xml.includes('android.intent.action.TTS_SERVICE')) {
    const queriesBlock = `    <queries>\n        <intent>\n            <action android:name="android.intent.action.TTS_SERVICE" />\n        </intent>\n        <intent>\n            <action android:name="android.speech.RecognitionService" />\n        </intent>\n    </queries>\n    <application`;
    xml = xml.replace('<application', queriesBlock);
  }

  if (!xml.includes('usesCleartextTraffic')) {
    xml = xml.replace(
      '<application',
      '<application android:usesCleartextTraffic="true"'
    );
  }

  // Add ACTION_SEND (text + image), ACTION_ASSIST, and launcher shortcuts meta-data to MainActivity
  if (!xml.includes('android.intent.action.SEND')) {
    const activityExtras = `            <intent-filter>\n                <action android:name="android.intent.action.SEND" />\n                <category android:name="android.intent.category.DEFAULT" />\n                <data android:mimeType="text/plain" />\n            </intent-filter>\n            <intent-filter>\n                <action android:name="android.intent.action.SEND" />\n                <category android:name="android.intent.category.DEFAULT" />\n                <data android:mimeType="image/*" />\n            </intent-filter>\n            <intent-filter>\n                <action android:name="android.intent.action.ASSIST" />\n                <category android:name="android.intent.category.DEFAULT" />\n            </intent-filter>\n            <meta-data\n                android:name="android.app.shortcuts"\n                android:resource="@xml/shortcuts" />\n        </activity>`;
    xml = xml.replace('</activity>', activityExtras);
  }

  // Register KeepAliveService, ReminderReceiver, DailyBriefReceiver & BootReceiver
  if (!xml.includes('KeepAliveService')) {
    const components = `        <service\n            android:name=".KeepAliveService"\n            android:exported="false"\n            android:foregroundServiceType="dataSync" />\n        <receiver\n            android:name=".ReminderReceiver"\n            android:exported="false" />\n        <receiver\n            android:name=".DailyBriefReceiver"\n            android:exported="false" />\n        <receiver\n            android:name=".BootReceiver"\n            android:exported="true">\n            <intent-filter>\n                <action android:name="android.intent.action.BOOT_COMPLETED" />\n                <action android:name="android.intent.action.LOCKED_BOOT_COMPLETED" />\n                <action android:name="android.intent.action.QUICKBOOT_POWERON" />\n            </intent-filter>\n        </receiver>\n    </application>`;
    xml = xml.replace('</application>', components);
  } else if (!xml.includes('BootReceiver')) {
    const bootComp = `        <receiver\n            android:name=".BootReceiver"\n            android:exported="true">\n            <intent-filter>\n                <action android:name="android.intent.action.BOOT_COMPLETED" />\n                <action android:name="android.intent.action.LOCKED_BOOT_COMPLETED" />\n                <action android:name="android.intent.action.QUICKBOOT_POWERON" />\n            </intent-filter>\n        </receiver>\n    </application>`;
    xml = xml.replace('</application>', bootComp);
  }

  // Explicitly disable any Google Analytics / Ad ID collection meta-data
  if (!xml.includes('google_analytics_adid_collection_enabled')) {
    const privacyMeta = `        <meta-data\n            android:name="google_analytics_adid_collection_enabled"\n            android:value="false" />\n        <meta-data\n            android:name="firebase_analytics_collection_deactivated"\n            android:value="true" />\n    </application>`;
    xml = xml.replace('</application>', privacyMeta);
  }

  fs.writeFileSync(manifestPath, xml, 'utf8');
  console.log('Configured AndroidManifest.xml with Theme.MSAi, permissions, queries, intents, shortcuts & services.');
}

// 7. Safely copy MS-@i launcher PNGs ONLY to raster density mipmap folders
// CRITICAL: Never copy PNGs into mipmap-anydpi-v26 (which contains ic_launcher.xml)
// or AAPT2 will fail with "Duplicate resources" (exit code 1)!
const iconPng = path.join(rootDir, 'public/pwa-512x512.png');
const maskablePng = path.join(rootDir, 'public/pwa-maskable-512x512.png');

if (fs.existsSync(resDir) && fs.existsSync(iconPng)) {
  const rasterDensities = [
    'mipmap-mdpi',
    'mipmap-hdpi',
    'mipmap-xhdpi',
    'mipmap-xxhdpi',
    'mipmap-xxxhdpi',
  ];

  for (const density of rasterDensities) {
    const dir = path.join(resDir, density);
    if (!fs.existsSync(dir)) continue;

    for (const target of ['ic_launcher', 'ic_launcher_round']) {
      if (!fs.existsSync(path.join(dir, `${target}.xml`))) {
        fs.copyFileSync(iconPng, path.join(dir, `${target}.png`));
      }
    }
    if (
      fs.existsSync(maskablePng) &&
      !fs.existsSync(path.join(dir, 'ic_launcher_foreground.xml'))
    ) {
      fs.copyFileSync(
        maskablePng,
        path.join(dir, 'ic_launcher_foreground.png')
      );
    }
  }

  const valuesDir = path.join(resDir, 'values');
  if (fs.existsSync(valuesDir)) {
    const xmlFiles = fs
      .readdirSync(valuesDir)
      .filter((f) => f.endsWith('.xml'));
    let updatedExisting = false;
    for (const file of xmlFiles) {
      const fullPath = path.join(valuesDir, file);
      const content = fs.readFileSync(fullPath, 'utf8');
      if (content.includes('name="ic_launcher_background"')) {
        const updated = content.replace(
          /<color\s+name="ic_launcher_background">[^<]*<\/color>/,
          '<color name="ic_launcher_background">#161617</color>'
        );
        fs.writeFileSync(fullPath, updated, 'utf8');
        updatedExisting = true;
        console.log(`Updated ic_launcher_background in values/${file}`);
        break;
      }
    }
    if (!updatedExisting) {
      fs.writeFileSync(
        path.join(valuesDir, 'ic_launcher_background.xml'),
        `<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <color name="ic_launcher_background">#161617</color>\n</resources>\n`,
        'utf8'
      );
      console.log('Created values/ic_launcher_background.xml');
    }
  }
  console.log('Applied MS-@i launcher icons safely (skipped mipmap-anydpi-v26).');
}
