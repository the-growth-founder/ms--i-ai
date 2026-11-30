import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {fileURLToPath} from 'url';
import {defineConfig} from 'vite';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const PWA_ONLY_FILES = [
  'manifest.json',
  'sw.js',
  'pwa-192x192.png',
  'pwa-512x512.png',
  'pwa-maskable-512x512.png',
  'apple-touch-icon.png',
];

export default defineConfig(() => {
  const isNativeBuild = process.env.CAPACITOR_BUILD === 'true';
  const outDirName = isNativeBuild ? 'www' : 'dist';

  return {
    base: isNativeBuild ? './' : '/',
    define: {
      __IS_NATIVE_BUILD__: JSON.stringify(isNativeBuild),
    },
    build: {
      outDir: outDirName,
      emptyOutDir: true,
    },
    plugins: [
      react(),
      tailwindcss(),
      {
        name: 'separate-pwa-and-native-builds',
        apply: 'build',
        transformIndexHtml(html: string): string {
          if (!isNativeBuild) {
            return html;
          }
          // Strip PWA manifest and web-app install meta tags from Native APK HTML
          return html
            .replace(/^\s*<link\s+rel="manifest"[^>]*>\s*\r?\n?/gm, '')
            .replace(/^\s*<link\s+rel="apple-touch-icon"[^>]*>\s*\r?\n?/gm, '')
            .replace(/^\s*<meta\s+name="mobile-web-app-capable"[^>]*>\s*\r?\n?/gm, '')
            .replace(/^\s*<meta\s+name="apple-mobile-web-app-[^"]*"[^>]*>\s*\r?\n?/gm, '');
        },
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const targetDir = path.resolve(__dirname, outDirName);
          if (!fs.existsSync(targetDir)) {
            return;
          }

          // Copy unbundled src/assets if present
          const srcAssets = path.resolve(__dirname, 'src/assets');
          if (fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, path.resolve(targetDir, 'src/assets'), {
              recursive: true,
              force: true,
            });
          }

          // Remove dev-only reference attachments from production bundles
          const devUploadsDir = path.resolve(targetDir, 'assets/aistudio');
          if (fs.existsSync(devUploadsDir)) {
            fs.rmSync(devUploadsDir, {recursive: true, force: true});
          }

          // Guarantee ZERO PWA files enter the Native Android APK bundle (www/)
          if (isNativeBuild) {
            for (const file of PWA_ONLY_FILES) {
              const p = path.resolve(targetDir, file);
              if (fs.existsSync(p)) {
                fs.rmSync(p, {force: true});
              }
            }
          }
        },
      },
    ],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
