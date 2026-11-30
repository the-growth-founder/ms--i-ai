import fs from 'fs';
import path from 'path';

const rootDir = process.cwd();
const androidDir = path.join(rootDir, 'android');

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

// 2. Configure AndroidManifest.xml permissions (Internet, Mic, Camera, Notifications)
const manifestPath = path.join(
  androidDir,
  'app/src/main/AndroidManifest.xml'
);
if (fs.existsSync(manifestPath)) {
  let xml = fs.readFileSync(manifestPath, 'utf8');
  const perms = [
    'android.permission.INTERNET',
    'android.permission.ACCESS_NETWORK_STATE',
    'android.permission.RECORD_AUDIO',
    'android.permission.MODIFY_AUDIO_SETTINGS',
    'android.permission.CAMERA',
    'android.permission.POST_NOTIFICATIONS',
  ];
  const missing = perms
    .filter((p) => !xml.includes(p))
    .map((p) => `    <uses-permission android:name="${p}" />`)
    .join('\n');
  if (missing) {
    xml = xml.replace('<application', `${missing}\n    <application`);
  }
  if (!xml.includes('usesCleartextTraffic')) {
    xml = xml.replace(
      '<application',
      '<application android:usesCleartextTraffic="true"'
    );
  }
  fs.writeFileSync(manifestPath, xml, 'utf8');
  console.log('Configured AndroidManifest.xml permissions.');
}

// 3. Patch android/app/build.gradle versionCode & versionName cleanly
const gradlePath = path.join(androidDir, 'app/build.gradle');
const versionCode = process.env.APP_VERSION_CODE || '10001';
const versionName = process.env.APP_VERSION_NAME || '1.1';

if (fs.existsSync(gradlePath)) {
  let gradle = fs.readFileSync(gradlePath, 'utf8');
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

  fs.writeFileSync(gradlePath, gradle, 'utf8');
  console.log(
    `Configured android/app/build.gradle -> versionName=${versionName}, versionCode=${versionCode}`
  );
}

// 4. Safely copy MS-@i launcher PNGs ONLY to raster density mipmap folders
// CRITICAL: Never copy PNGs into mipmap-anydpi-v26 (which contains ic_launcher.xml)
// or AAPT2 will fail with "Duplicate resources" (exit code 1)!
const resDir = path.join(androidDir, 'app/src/main/res');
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

    // Only replace PNGs that don't collide with XML resources in the same directory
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

  // Update ic_launcher_background color cleanly without creating duplicate color definitions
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
