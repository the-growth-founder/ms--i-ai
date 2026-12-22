# Third-Party Notices

**MS-@i** is licensed under the **GNU General Public License v3.0 (`GPL-3.0-only`)** (see [LICENSE](./LICENSE)).

This project bundles or uses the following open-source libraries, fonts, and build tools. Each remains subject to its respective license, and all listed licenses are compatible with distributing MS-@i under GPL-3.0.

## Runtime & Bundled Dependencies

| Package | Version | License | Notes |
| --- | --- | --- | --- |
| [`@fontsource/hind-siliguri`](https://www.npmjs.com/package/@fontsource/hind-siliguri) | `5.3.1` | `OFL-1.1` (SIL Open Font License 1.1) | Bundled offline Bengali/Latin UI font (Google Inc.) |
| [`pdfjs-dist`](https://www.npmjs.com/package/pdfjs-dist) | `6.5.438` | `Apache-2.0` | Local offline PDF text extraction & worker |
| [`react`](https://www.npmjs.com/package/react) | `19.3.1` | `MIT` | UI runtime |
| [`react-dom`](https://www.npmjs.com/package/react-dom) | `19.3.1` | `MIT` | DOM renderer for React |
| [`express`](https://www.npmjs.com/package/express) | `4.22.3` | `MIT` | Optional local Node.js server entry |

## Build & Development Tools

| Package | Version | License |
| --- | --- | --- |
| [`vite`](https://www.npmjs.com/package/vite) | `8.4.2` | `MIT` |
| [`@vitejs/plugin-react`](https://www.npmjs.com/package/@vitejs/plugin-react) | `6.3.1` | `MIT` |
| [`tailwindcss`](https://www.npmjs.com/package/tailwindcss) | `4.3.5` | `MIT` |
| [`@tailwindcss/vite`](https://www.npmjs.com/package/@tailwindcss/vite) | `4.3.5` | `MIT` |
| [`typescript`](https://www.npmjs.com/package/typescript) | `7.0.2` | `Apache-2.0` |
| [`tsx`](https://www.npmjs.com/package/tsx) | `4.23.15` | `MIT` |
| `@types/express` | `4.17.25` | `MIT` |
| `@types/node` | `26.6.12` | `MIT` |
| `@types/react` | `19.3.3` | `MIT` |
| `@types/react-dom` | `19.3.0` | `MIT` |

## Android Packaging Dependencies (Installed During CI Build)

The native Android APK workflow wraps the `www/` bundle using open-source libraries with no ads or analytics trackers:

| Package | License |
| --- | --- |
| `@capacitor/core`, `@capacitor/cli`, `@capacitor/android` (`^7.0.0`) | `MIT` |
| `androidx.webkit:webkit`, `androidx.biometric:biometric`, `androidx.core:core-ktx`, `androidx.activity:activity-ktx`, `androidx.appcompat:appcompat` | `Apache-2.0` |
| `com.squareup.okhttp3:okhttp` | `Apache-2.0` |
| `org.jetbrains.kotlin` (Gradle plugin) | `Apache-2.0` |

*Versions listed for runtime/build packages reflect the installed workspace at the time this notice was generated. Always check each package's `LICENSE` file for full license text.*
