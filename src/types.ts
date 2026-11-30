export type ModelTierId = 'ultra' | 'fast' | 'mini';

export interface ModelOption {
  id: ModelTierId;
  name: string;
  subtitle: string;
  badge?: string;
  backendModel: string;
  supportsVision: boolean;
  supportsFiles: boolean;
  thinkingLevel: 'HIGH' | 'LOW' | 'MINIMAL';
  displayAlias: string;
}

export interface AttachmentItem {
  id: string;
  name: string;
  mimeType: string;
  sizeBytes: number;
  kind: 'image' | 'file';
  dataBase64: string; // raw base64 without data URL prefix
  previewUrl?: string; // data URL for image preview
  status: 'ready' | 'error';
}

export interface SourceItem {
  title: string;
  url: string;
  domain: string;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  thinkingSummary?: string;
  attachments?: AttachmentItem[];
  sources?: SourceItem[];
  searchedSourcesCount?: number;
  createdAt: number;
  modelId?: ModelTierId;
  isError?: boolean;
}

export interface Conversation {
  id: string;
  title: string;
  pinned: boolean;
  unread?: boolean;
  updatedAt: number;
  modelId: ModelTierId;
  messages: ChatMessage[];
}

export interface SavedItem {
  id: string;
  conversationId: string;
  conversationTitle: string;
  messageId: string;
  content: string;
  sources?: SourceItem[];
  savedAt: number;
}

export type AppView =
  | 'chat'
  | 'live-voice'
  | 'history'
  | 'saved'
  | 'model-preferences'
  | 'settings'
  | 'admin'
  | 'admin-connections'
  | 'admin-connect-api'
  | 'account'
  | 'about';

export type SettingsSubView =
  | 'main'
  | 'general'
  | 'chat'
  | 'privacy'
  | 'voice';

export type AdminSubView =
  | 'menu'
  | 'overview'
  | 'models'
  | 'connections'
  | 'connect-api'
  | 'apk-pwa'
  | 'prompts'
  | 'audit'
  | 'database';

export type ServiceTypeId = 'model' | 'search' | 'crawl' | 'voice';
export type PlatformMode = 'website' | 'pwa' | 'native';

export type ResponseStyle = 'concise' | 'balanced' | 'detailed';
export type VoicePreset = 'Zephyr' | 'Kore' | 'Puck' | 'Charon' | 'Fenrir';

export interface AppSettings {
  language: 'en' | 'bn';
  theme: 'dark' | 'light';
  defaultModel: ModelTierId;
  webSearchEnabled: boolean;
  urlCrawlEnabled: boolean;
  systemInstructions: string;
  responseStyle: ResponseStyle;
  voiceLanguage: 'auto' | 'en-US' | 'bn-BD';
  voicePreset: VoicePreset;
  readAloud: boolean;
  platformMode?: PlatformMode;
  backendServerUrl?: string;
}

export interface AuditLogEntry {
  id: string;
  action: string;
  detail: string;
  timestamp: number;
  level: 'info' | 'success' | 'warning';
}

export interface ServiceConnectionStatus {
  id: ServiceTypeId;
  label: string;
  providerName: string;
  baseUrl?: string;
  maskedKey: string;
  status: 'Connected' | 'Standby' | 'Error';
  latencyMs?: number;
  lastTestedAt?: number;
}
