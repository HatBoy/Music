#!/usr/bin/env node
/**
 * Deterministic Native Project Configurator for 唱谱台 (com.changputai.app)
 *
 * Runs right after `npx cap add <platform>` and `npx cap sync <platform>` in GitHub Actions
 * (or local builds) to inject Chinese permission prompts, Universal iPhone+iPad support,
 * dark studio launch backgrounds, app display name, version numbers, and export compliance flags.
 */

import fs from 'node:fs';
import path from 'node:path';

const APP_NAME = '唱谱台';
const APP_VERSION = process.env.APP_VERSION || '1.0.0';
const BUILD_NUMBER = String(process.env.BUILD_NUMBER || '1');

const args = process.argv.slice(2);
const platformArg = args.find((a) => a.startsWith('--platform='))?.split('=')[1] || 'all';

function log(msg) {
  console.log(`[configure-native] ${msg}`);
}

function patchAndroid() {
  const androidRoot = path.resolve('android');
  if (!fs.existsSync(androidRoot)) {
    throw new Error('android/ directory does not exist. Run `npx cap add android` first.');
  }

  // 1. Patch AndroidManifest.xml with camera, mic, audio, wake lock, and media permissions
  const manifestPath = path.join(androidRoot, 'app/src/main/AndroidManifest.xml');
  if (fs.existsSync(manifestPath)) {
    let xml = fs.readFileSync(manifestPath, 'utf8');
    const requiredSnippets = [
      '<uses-permission android:name="android.permission.CAMERA" />',
      '<uses-permission android:name="android.permission.RECORD_AUDIO" />',
      '<uses-permission android:name="android.permission.MODIFY_AUDIO_SETTINGS" />',
      '<uses-permission android:name="android.permission.WAKE_LOCK" />',
      '<uses-permission android:name="android.permission.READ_MEDIA_VIDEO" />',
      '<uses-permission android:name="android.permission.WRITE_EXTERNAL_STORAGE" android:maxSdkVersion="28" />',
      '<uses-feature android:name="android.hardware.camera.front" android:required="false" />',
      '<uses-feature android:name="android.hardware.microphone" android:required="false" />',
    ];

    const missing = requiredSnippets.filter((line) => !xml.includes(line));
    if (missing.length > 0) {
      xml = xml.replace('</manifest>', `    ${missing.join('\n    ')}\n</manifest>`);
    }

    // Ensure hardware acceleration is enabled on application
    if (!xml.includes('android:hardwareAccelerated="true"')) {
      xml = xml.replace('<application', '<application\n        android:hardwareAccelerated="true"');
    }

    // Ensure main activity handles uiMode changes without recreating WebView / interrupting active recordings
    xml = xml.replace(/android:configChanges="([^"]*)"/g, (match, flags) => {
      if (flags.split('|').includes('uiMode')) return match;
      return `android:configChanges="${flags}|uiMode"`;
    });

    fs.writeFileSync(manifestPath, xml, 'utf8');
    log('Patched AndroidManifest.xml permissions, hardware acceleration & uiMode configChanges.');
  }

  // 2. Patch strings.xml for Chinese app name
  const stringsPath = path.join(androidRoot, 'app/src/main/res/values/strings.xml');
  if (fs.existsSync(stringsPath)) {
    let strings = fs.readFileSync(stringsPath, 'utf8');
    strings = strings
      .replace(/<string name="app_name">[^<]*<\/string>/, `<string name="app_name">${APP_NAME}</string>`)
      .replace(
        /<string name="title_activity_main">[^<]*<\/string>/,
        `<string name="title_activity_main">${APP_NAME}</string>`
      );
    fs.writeFileSync(stringsPath, strings, 'utf8');
    log(`Set Android app_name to "${APP_NAME}".`);
  }

  // 3. Configure DayNight colors.xml (Warm Paper Light) + values-night/colors.xml (Obsidian Dark)
  //    and dedicated ic_launcher_background.xml (avoids aapt2 duplicate color resource error!)
  const lightColorsPath = path.join(androidRoot, 'app/src/main/res/values/colors.xml');
  const lightColorsXml = `<?xml version="1.0" encoding="utf-8"?>
<resources>
    <color name="colorPrimary">#F5F2EB</color>
    <color name="colorPrimaryDark">#F5F2EB</color>
    <color name="colorAccent">#3B5BDB</color>
</resources>
`;
  fs.mkdirSync(path.dirname(lightColorsPath), { recursive: true });
  fs.writeFileSync(lightColorsPath, lightColorsXml, 'utf8');

  const darkColorsPath = path.join(androidRoot, 'app/src/main/res/values-night/colors.xml');
  const darkColorsXml = `<?xml version="1.0" encoding="utf-8"?>
<resources>
    <color name="colorPrimary">#0E1116</color>
    <color name="colorPrimaryDark">#0E1116</color>
    <color name="colorAccent">#4F6DF5</color>
</resources>
`;
  fs.mkdirSync(path.dirname(darkColorsPath), { recursive: true });
  fs.writeFileSync(darkColorsPath, darkColorsXml, 'utf8');

  const launcherBgPath = path.join(androidRoot, 'app/src/main/res/values/ic_launcher_background.xml');
  const launcherBgXml = `<?xml version="1.0" encoding="utf-8"?>
<resources>
    <color name="ic_launcher_background">#0D1426</color>
</resources>
`;
  fs.writeFileSync(launcherBgPath, launcherBgXml, 'utf8');

  // Ensure styles.xml uses DayNight parents so values-night and system dark mode take effect natively
  const stylesPath = path.join(androidRoot, 'app/src/main/res/values/styles.xml');
  if (fs.existsSync(stylesPath)) {
    let styles = fs.readFileSync(stylesPath, 'utf8');
    styles = styles
      .replace(/Theme\.AppCompat\.Light\.NoActionBar/g, 'Theme.AppCompat.DayNight.NoActionBar')
      .replace(/Theme\.AppCompat\.NoActionBar/g, 'Theme.AppCompat.DayNight.NoActionBar')
      .replace(/Theme\.AppCompat\.Light\.DarkActionBar/g, 'Theme.AppCompat.DayNight.DarkActionBar');
    fs.writeFileSync(stylesPath, styles, 'utf8');
    log('Patched Android styles.xml & DayNight colors (Light #F5F2EB / Dark #0E1116).');
  }

  // 4. Patch app/build.gradle for versionCode, versionName, and optional CI release signing
  const gradlePath = path.join(androidRoot, 'app/build.gradle');
  if (fs.existsSync(gradlePath)) {
    let gradle = fs.readFileSync(gradlePath, 'utf8');
    gradle = gradle
      .replace(/versionCode\s+\d+/, `versionCode ${Number.parseInt(BUILD_NUMBER, 10) || 1}`)
      .replace(/versionName\s+"[^"]*"/, `versionName "${APP_VERSION}"`);

    if (process.env.ANDROID_KEYSTORE_PATH && !gradle.includes('signingConfigs')) {
      const signingBlock = `
    signingConfigs {
        release {
            storeFile file(System.getenv("ANDROID_KEYSTORE_PATH"))
            storePassword System.getenv("ANDROID_KEYSTORE_PASSWORD")
            keyAlias System.getenv("ANDROID_KEY_ALIAS")
            keyPassword System.getenv("ANDROID_KEY_PASSWORD")
        }
    }
    buildTypes {`;
      gradle = gradle.replace(/buildTypes\s*\{/, signingBlock);
      gradle = gradle.replace(
        /release\s*\{/,
        `release {\n            signingConfig signingConfigs.release`
      );
    }

    fs.writeFileSync(gradlePath, gradle, 'utf8');
    log(`Updated Android versionName=${APP_VERSION}, versionCode=${BUILD_NUMBER}.`);
  }
}

function patchIOS() {
  const iosRoot = path.resolve('ios');
  if (!fs.existsSync(iosRoot)) {
    throw new Error('ios/ directory does not exist. Run `npx cap add ios` first.');
  }

  // 1. Patch Info.plist with Chinese permission prompts, display name, Universal orientations, and non-exempt encryption flag
  const plistPath = path.join(iosRoot, 'App/App/Info.plist');
  if (fs.existsSync(plistPath)) {
    let plist = fs.readFileSync(plistPath, 'utf8');

    const setOrInsertKey = (key, valueXml) => {
      const regex = new RegExp(`<key>${key}</key>\\s*(?:<string>[\\s\\S]*?</string>|<true\\s*/>|<false\\s*/>|<array>[\\s\\S]*?</array>)`);
      const entry = `<key>${key}</key>\n\t${valueXml}`;
      if (regex.test(plist)) {
        plist = plist.replace(regex, entry);
      } else {
        plist = plist.replace(/<\/dict>\s*<\/plist>/, `\t${entry}\n</dict>\n</plist>`);
      }
    };

    setOrInsertKey('CFBundleDisplayName', `<string>${APP_NAME}</string>`);
    setOrInsertKey('CFBundleDevelopmentRegion', '<string>zh_CN</string>');
    setOrInsertKey(
      'NSCameraUsageDescription',
      '<string>唱谱台需要使用前置摄像头录制您的排练与演唱画面。</string>'
    );
    setOrInsertKey(
      'NSMicrophoneUsageDescription',
      '<string>唱谱台需要使用麦克风清晰采集您的人声与外放伴奏声场。</string>'
    );
    setOrInsertKey(
      'NSPhotoLibraryAddUsageDescription',
      '<string>唱谱台需要将合并完成的录唱视频一键保存到您的系统相册。</string>'
    );
    setOrInsertKey(
      'NSPhotoLibraryUsageDescription',
      '<string>唱谱台需要访问照片权限以保存并确认您导出的录唱视频。</string>'
    );
    // Adaptive status bar style that follows system Light/Dark at launch and yields to StatusBar plugin at runtime
    setOrInsertKey('UIStatusBarStyle', '<string>UIStatusBarStyleDefault</string>');
    setOrInsertKey('UIViewControllerBasedStatusBarAppearance', '<true/>');
    setOrInsertKey('ITSAppUsesNonExemptEncryption', '<false/>');
    setOrInsertKey(
      'UISupportedInterfaceOrientations',
      `<array>
		<string>UIInterfaceOrientationPortrait</string>
		<string>UIInterfaceOrientationLandscapeLeft</string>
		<string>UIInterfaceOrientationLandscapeRight</string>
	</array>`
    );
    setOrInsertKey(
      'UISupportedInterfaceOrientations~ipad',
      `<array>
		<string>UIInterfaceOrientationPortrait</string>
		<string>UIInterfaceOrientationPortraitUpsideDown</string>
		<string>UIInterfaceOrientationLandscapeLeft</string>
		<string>UIInterfaceOrientationLandscapeRight</string>
	</array>`
    );

    fs.writeFileSync(plistPath, plist, 'utf8');
    log('Patched iOS Info.plist with Chinese permissions, adaptive Light/Dark status bar, Universal orientations, and TestFlight compliance.');
  }

  // 2. Patch Xcode project.pbxproj for Universal iPhone + iPad (1,2), deployment target 16.0,
  //    version/build numbers, and App-target-only Manual signing (avoids breaking SPM package targets)
  const pbxprojPath = path.join(iosRoot, 'App/App.xcodeproj/project.pbxproj');
  if (fs.existsSync(pbxprojPath)) {
    let pbx = fs.readFileSync(pbxprojPath, 'utf8');
    pbx = pbx
      .replace(/TARGETED_DEVICE_FAMILY\s*=\s*"?[^";]+"?;/g, 'TARGETED_DEVICE_FAMILY = "1,2";')
      .replace(/MARKETING_VERSION\s*=\s*[^;]+;/g, `MARKETING_VERSION = ${APP_VERSION};`)
      .replace(/CURRENT_PROJECT_VERSION\s*=\s*[^;]+;/g, `CURRENT_PROJECT_VERSION = ${BUILD_NUMBER};`)
      .replace(/IPHONEOS_DEPLOYMENT_TARGET\s*=\s*[^;]+;/g, 'IPHONEOS_DEPLOYMENT_TARGET = 16.0;');

    const teamId = (process.env.APPLE_TEAM_ID || '').trim();
    const profileName = (process.env.APPLE_PROFILE_NAME || '').trim();
    if (teamId) {
      // Patch ONLY XCBuildConfiguration blocks belonging to the App target (which contain PRODUCT_BUNDLE_IDENTIFIER)
      pbx = pbx.replace(
        /(\{[^{}]*isa = XCBuildConfiguration;\s*buildSettings = \{)([\s\S]*?)(\};\s*name = (Debug|Release);\s*\})/g,
        (fullMatch, header, settings, footer, configName) => {
          if (!settings.includes('PRODUCT_BUNDLE_IDENTIFIER')) {
            return fullMatch;
          }
          let updated = settings;
          const setSetting = (key, val) => {
            const re = new RegExp(`^\\s*${key}\\s*=\\s*[^;]*;`, 'm');
            if (re.test(updated)) {
              updated = updated.replace(re, `\t\t\t\t${key} = ${val};`);
            } else {
              updated = updated.replace(
                /(PRODUCT_BUNDLE_IDENTIFIER\s*=\s*[^;]+;)/,
                `$1\n\t\t\t\t${key} = ${val};`
              );
            }
          };

          setSetting('DEVELOPMENT_TEAM', teamId);
          if (configName === 'Release' && profileName) {
            setSetting('CODE_SIGN_STYLE', 'Manual');
            setSetting('CODE_SIGN_IDENTITY', '"Apple Distribution"');
            setSetting('"CODE_SIGN_IDENTITY[sdk=iphoneos*]"', '"Apple Distribution"');
            setSetting('PROVISIONING_PROFILE_SPECIFIER', `"${profileName.replace(/"/g, '\\"')}"`);
          }
          return `${header}${updated}${footer}`;
        }
      );
    }

    fs.writeFileSync(pbxprojPath, pbx, 'utf8');
    log(
      `Patched Xcode project.pbxproj: Universal (1,2), v${APP_VERSION} (${BUILD_NUMBER})${
        teamId && profileName ? `, Manual App signing (${teamId} / ${profileName})` : ''
      }.`
    );
  }

  // 3. Patch LaunchScreen.storyboard background to systemBackgroundColor so cold start adapts to iOS Light/Dark automatically
  const launchPath = path.join(iosRoot, 'App/App/Base.lproj/LaunchScreen.storyboard');
  if (fs.existsSync(launchPath)) {
    let storyboard = fs.readFileSync(launchPath, 'utf8');
    storyboard = storyboard.replace(
      /<color key="backgroundColor"[^>]*\/>/g,
      '<color key="backgroundColor" systemColor="systemBackgroundColor"/>'
    );
    fs.writeFileSync(launchPath, storyboard, 'utf8');
    log('Patched iOS LaunchScreen.storyboard to adaptive systemBackgroundColor.');
  }
}

if (platformArg === 'android' || platformArg === 'all') {
  patchAndroid();
}
if (platformArg === 'ios' || platformArg === 'all') {
  patchIOS();
}
