/// <reference types="vite/client" />

declare const __IS_NATIVE_BUILD__: boolean;

interface Window {
  MSNative?: unknown;
  Capacitor?: {
    isNativePlatform?: () => boolean;
  };
}
