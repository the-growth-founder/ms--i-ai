# MS-@i

**MS-@i** is a fast, private, bilingual (English & বাংলা) AI workspace built as a Progressive Web App (PWA) and a native Android APK. Users bring their own API keys, stored locally on their device, with zero telemetry, ads, or analytics trackers.

**MS-@i** হলো একটি দ্রুত, প্রাইভেট এবং বাংলা-ইংরেজি দ্বিভাষিক AI ওয়ার্কস্পেস (ওয়েব/PWA ও Android APK)। এতে কোনো বিজ্ঞাপন বা ট্র্যাকার নেই—আপনার API key আপনার নিজের ডিভাইসেই নিরাপদে সংরক্ষিত থাকে।

---

## Features / প্রধান সুবিধাসমূহ

- **Smart Model Auto-Routing** — Automatically switches between Mini, Fast, and Ultra models based on your prompt, with active model indicator, full model list toggle, and built-in model capability overview (`Test my models`).
- **Web Search & Resilient Page Reader** — Multi-provider search with failover crawling, prompt-injection flagging, and a built-in Search Quality Check inside Tools.
- **Offline PDF & Document/Data Tools** — Local `pdfjs-dist` PDF text extraction, CSV/data profiling, and offline bundled **Hind Siliguri** Bengali/Latin typography.
- **Privacy & Key Protection** — Optional PIN gate for opening API keys, zero ads/analytics, and explicit removal of Android `AD_ID` permission.
- **Bilingual & Voice Ready** — Full English and বাংলা interface with voice input/output and mobile-friendly sheets.
- **PWA + Native Android APK** — Clean separation between the Website/PWA bundle (`dist/`) and the native Capacitor Android bundle (`www/`).

---

## Build Instructions / বিল্ড করার নিয়ম

### Requirements
- Node.js 20+ (CI uses Node.js 22)
- npm

### Local Development
```bash
npm install
npm run dev
```

### Production Builds
```bash
# Type check
npm run lint

# 1. Website & PWA bundle (outputs to dist/)
npm run build

# 2. Native Android web bundle without PWA files (outputs to www/)
npm run build:apk-web
```

### Automated Android APK Build
Push to `main` (or trigger manually from **Actions → Build Website, PWA & Signed Android APK**). GitHub Actions builds and publishes both:
- `MS-i-workspace.apk` (signed native Android APK)
- `MS-Ai-Website-and-PWA-Bundle.zip` (Website & PWA production bundle)

---

## Privacy / গোপনীয়তা

- All chats, preferences, and API keys stay locally in your browser or Android device storage.
- No analytics, ad SDKs, or tracking permissions are included (`com.google.android.gms.permission.AD_ID` is explicitly removed).
- Requests go directly from your device to the AI/search providers you configure.

---

## Open-Source License / লাইসেন্স

This project is licensed under the **GNU General Public License v3.0 (`GPL-3.0-only`)**.
- Full license text: [LICENSE](./LICENSE)
- Copyright notice: [NOTICE](./NOTICE)
- Third-party libraries & fonts: [THIRD_PARTY_NOTICES.md](./THIRD_PARTY_NOTICES.md)

Anyone may use, study, share, and modify this app, **provided they keep the original copyright notice and release any modified version under the same GPL-3.0 license**. It cannot be secretly converted into a closed-source clone.

যে কেউ এই অ্যাপটি ব্যবহার, শেয়ার বা পরিবর্তন করতে পারবেন—তবে অবশ্যই **মূল কপিরাইট ও নাম রাখতে হবে এবং পরিবর্তিত কোডও GPL-3.0 লাইসেন্সেই ওপেন সোর্স হিসেবে প্রকাশ করতে হবে**।

---

## Store Distribution (F-Droid & Aptoide)

- Fastlane metadata is included in [`fastlane/metadata/android/`](./fastlane/metadata/android/) (`en-US` and `bn-BD`).
- An F-Droid submission recipe template is provided at [`fdroid/com.msai.app.yml`](./fdroid/com.msai.app.yml).
- **Important:** Before submitting to F-Droid, make your GitHub repository **Public** (`Settings → Danger Zone → Change repository visibility → Make public`).
- For **Aptoide**, you can publish the signed `MS-i-workspace.apk` directly via the Aptoide Developer Portal / Catappult using the descriptions in `fastlane/metadata/android/`.
