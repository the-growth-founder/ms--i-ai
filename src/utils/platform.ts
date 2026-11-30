import type { PlatformMode } from '../types';

export const DEFAULT_CLOUD_BACKEND_URL =
  'https://ais-pre-i7srvc4pbvxiuheyo2ts4k-37388009696.asia-southeast1.run.app';

export function isCapacitorNative(): boolean {
  if (typeof window === 'undefined') return false;
  const win = window as unknown as {
    Capacitor?: { isNativePlatform?: () => boolean; getPlatform?: () => string };
  };
  if (win.Capacitor?.isNativePlatform?.()) return true;
  const { protocol, hostname, port } = window.location;
  if (protocol === 'capacitor:' || protocol === 'file:') return true;
  // Capacitor Android default server is https://localhost (with empty port)
  if (protocol === 'https:' && hostname === 'localhost' && !port) return true;
  return false;
}

export function isStandalonePWA(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    window.matchMedia?.('(display-mode: standalone)').matches ||
    (window.navigator as unknown as { standalone?: boolean }).standalone === true
  );
}

export function detectRuntimePlatformMode(savedMode?: PlatformMode): PlatformMode {
  if (isCapacitorNative()) return 'native';
  if (isStandalonePWA()) return 'pwa';
  return savedMode ?? 'native';
}

export function resolveApiUrl(apiPath: string, customBackendUrl?: string): string {
  const cleanCustom = customBackendUrl?.trim().replace(/\/+$/, '');
  if (cleanCustom && /^https?:\/\//i.test(cleanCustom)) {
    return `${cleanCustom}${apiPath}`;
  }
  if (isCapacitorNative()) {
    return `${DEFAULT_CLOUD_BACKEND_URL}${apiPath}`;
  }
  return apiPath;
}

export function resolveLiveWsUrl(voicePreset: string, customBackendUrl?: string): string {
  const cleanCustom = customBackendUrl?.trim().replace(/\/+$/, '');
  if (cleanCustom && /^https?:\/\//i.test(cleanCustom)) {
    const wsBase = cleanCustom.replace(/^http/i, 'ws');
    return `${wsBase}/api/live?voice=${encodeURIComponent(voicePreset)}`;
  }
  if (isCapacitorNative()) {
    const wsBase = DEFAULT_CLOUD_BACKEND_URL.replace(/^http/i, 'ws');
    return `${wsBase}/api/live?voice=${encodeURIComponent(voicePreset)}`;
  }
  const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${proto}//${window.location.host}/api/live?voice=${encodeURIComponent(voicePreset)}`;
}
