import type { AppSettings, AuditLogEntry, Conversation, SavedItem } from '../types';
import { DEFAULT_SETTINGS } from './chatLogic';

const KEYS = {
  conversations: 'ms_ai_conversations_clean_v1',
  saved: 'ms_ai_saved_clean_v1',
  settings: 'ms_ai_settings_clean_v1',
  audit: 'ms_ai_audit_clean_v1',
};

function safeParse<T>(raw: string | null, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function loadConversations(): Conversation[] {
  if (typeof window === 'undefined') return [];
  const raw = window.localStorage.getItem(KEYS.conversations);
  if (!raw) return [];
  const parsed = safeParse<Conversation[]>(raw, []);
  return Array.isArray(parsed) ? parsed : [];
}

export function saveConversations(conversations: Conversation[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(KEYS.conversations, JSON.stringify(conversations));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadSavedItems(): SavedItem[] {
  if (typeof window === 'undefined') return [];
  const raw = window.localStorage.getItem(KEYS.saved);
  if (!raw) return [];
  const parsed = safeParse<SavedItem[]>(raw, []);
  return Array.isArray(parsed) ? parsed : [];
}

export function saveSavedItems(items: SavedItem[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(KEYS.saved, JSON.stringify(items));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadSettings(): AppSettings {
  if (typeof window === 'undefined') return DEFAULT_SETTINGS;
  const raw = window.localStorage.getItem(KEYS.settings);
  const parsed = safeParse<Partial<AppSettings>>(raw, {});
  return { ...DEFAULT_SETTINGS, ...parsed };
}

export function saveSettings(settings: AppSettings): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(KEYS.settings, JSON.stringify(settings));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadLocalAuditLog(): AuditLogEntry[] {
  if (typeof window === 'undefined') return [];
  const raw = window.localStorage.getItem(KEYS.audit);
  const parsed = safeParse<AuditLogEntry[]>(raw, []);
  return Array.isArray(parsed) ? parsed : [];
}

export function appendLocalAuditLog(
  entry: Omit<AuditLogEntry, 'id' | 'timestamp'>
): AuditLogEntry[] {
  const existing = loadLocalAuditLog();
  const next: AuditLogEntry[] = [
    {
      ...entry,
      id: `evt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      timestamp: Date.now(),
    },
    ...existing,
  ].slice(0, 50);
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(KEYS.audit, JSON.stringify(next));
    } catch {
      // Ignore storage quota errors
    }
  }
  return next;
}

export function estimateStorageUsageKB(): number {
  if (typeof window === 'undefined') return 0;
  let totalChars = 0;
  for (const key of Object.values(KEYS)) {
    const val = window.localStorage.getItem(key);
    if (val) totalChars += val.length;
  }
  return totalChars === 0 ? 0 : Math.max(1, Math.round((totalChars * 2) / 1024));
}

export function clearAllStoredHistory(): void {
  if (typeof window === 'undefined') return;
  window.localStorage.setItem(KEYS.conversations, JSON.stringify([]));
  window.localStorage.setItem(KEYS.saved, JSON.stringify([]));
}
