import React, { useState } from 'react';
import {
  ArrowLeft,
  ChevronRight,
  Download,
  FileText,
  Globe,
  Info,
  KeyRound,
  Lock,
  MessageSquareText,
  Settings as SettingsIcon,
  Trash2,
  Volume2,
} from 'lucide-react';
import type {
  AppSettings,
  PlatformMode,
  ResponseStyle,
  SettingsSubView,
  VoicePreset,
} from '../types';
import { estimateStorageUsageKB } from '../utils/storage';
import { PWAInstallButton } from './PWAInstallButton';

interface SettingsViewProps {
  settings: AppSettings;
  onBack: () => void;
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
  onOpenModels: () => void;
  onOpenProviders: () => void;
  onOpenAbout: () => void;
  onClearHistory: () => void;
  onExportData: () => void;
}

const VOICE_PRESETS: VoicePreset[] = ['Zephyr', 'Kore', 'Puck', 'Charon', 'Fenrir'];

export const SettingsView: React.FC<SettingsViewProps> = ({
  settings,
  onBack,
  onUpdateSettings,
  onOpenModels,
  onOpenProviders,
  onOpenAbout,
  onClearHistory,
  onExportData,
}) => {
  const [subView, setSubView] = useState<SettingsSubView>('main');
  const [confirmClear, setConfirmClear] = useState(false);

  const handleHeaderBack = () => {
    if (subView !== 'main') {
      setSubView('main');
      setConfirmClear(false);
    } else {
      onBack();
    }
  };

  const subTitleMap: Record<SettingsSubView, string> = {
    main: 'Settings',
    general: 'General',
    chat: 'Chat',
    privacy: 'Privacy',
    voice: 'Voice',
  };

  return (
    <div className="flex flex-col h-full bg-white dark:bg-[#0F0F10] text-slate-900 dark:text-[#F3F4F6] overflow-y-auto">
      <div className="mx-auto w-full max-w-[640px] px-4 md:px-6 pt-5 pb-10">
        {/* Top Bar matching Mockup 8: Back arrow left, Settings• centered */}
        <header className="relative flex items-center justify-center h-[52px] mb-4">
          <button
            type="button"
            onClick={handleHeaderBack}
            aria-label={subView === 'main' ? 'Back to chat' : 'Back to Settings'}
            className="absolute left-0 min-w-[44px] min-h-[44px] -ml-2 inline-flex items-center justify-center rounded-xl text-slate-600 dark:text-[#B4B6BE] hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/[0.06] transition-colors"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>

          <h1 className="font-display text-[22px] font-medium tracking-tight text-slate-900 dark:text-white inline-flex items-start gap-1">
            <span>{subTitleMap[subView]}</span>
            {subView === 'main' && (
              <span
                aria-hidden="true"
                className="mt-0.5 w-2 h-2 rounded-full bg-[#F25420]"
              />
            )}
          </h1>
        </header>

        {subView === 'main' && (
          <div className="divide-y divide-slate-200/80 dark:divide-white/[0.07]">
            {/* 1. General */}
            <button
              type="button"
              onClick={() => setSubView('general')}
              className="w-full py-4 px-1 flex items-center justify-between gap-4 text-left hover:bg-slate-50 dark:hover:bg-white/[0.02] transition-colors"
            >
              <div className="flex items-center gap-4 min-w-0">
                <SettingsIcon className="w-5 h-5 text-slate-500 dark:text-[#8E8E93] stroke-[1.6] shrink-0" />
                <div className="min-w-0">
                  <p className="text-[17px] text-slate-900 dark:text-white">General</p>
                  <p className="text-[13.5px] text-slate-500 dark:text-[#787A82] mt-0.5">
                    Language ({settings.language === 'bn' ? 'বাংলা' : 'English'}), Theme (
                    {settings.theme === 'dark' ? 'Dark' : 'Light'})
                  </p>
                </div>
              </div>
              <ChevronRight className="w-4 h-4 text-slate-400 dark:text-[#636366] shrink-0" />
            </button>

            {/* 2. Models */}
            <button
              type="button"
              onClick={onOpenModels}
              className="w-full py-4 px-1 flex items-center justify-between gap-4 text-left hover:bg-slate-50 dark:hover:bg-white/[0.02] transition-colors"
            >
              <div className="flex items-center gap-4 min-w-0">
                <FileText className="w-5 h-5 text-slate-500 dark:text-[#8E8E93] stroke-[1.6] shrink-0" />
                <div className="min-w-0">
                  <p className="text-[17px] text-slate-900 dark:text-white">Models</p>
                  <p className="text-[13.5px] text-slate-500 dark:text-[#787A82] mt-0.5">
                    Default Model & Preferences
                  </p>
                </div>
              </div>
              <ChevronRight className="w-4 h-4 text-slate-400 dark:text-[#636366] shrink-0" />
            </button>

            {/* 3. Providers */}
            <button
              type="button"
              onClick={onOpenProviders}
              className="w-full py-4 px-1 flex items-center justify-between gap-4 text-left hover:bg-slate-50 dark:hover:bg-white/[0.02] transition-colors"
            >
              <div className="flex items-center gap-4 min-w-0">
                <KeyRound className="w-5 h-5 text-slate-500 dark:text-[#8E8E93] stroke-[1.6] shrink-0" />
                <div className="min-w-0">
                  <p className="text-[17px] text-slate-900 dark:text-white">Providers</p>
                  <p className="text-[13.5px] text-slate-500 dark:text-[#787A82] mt-0.5">
                    API Providers & Keys
                  </p>
                </div>
              </div>
              <ChevronRight className="w-4 h-4 text-slate-400 dark:text-[#636366] shrink-0" />
            </button>

            {/* 4. Web Search with Orange Toggle Switch (Mockup 8) */}
            <div className="py-4 px-1 flex items-center justify-between gap-4">
              <div className="flex items-center gap-4 min-w-0">
                <Globe className="w-5 h-5 text-slate-500 dark:text-[#8E8E93] stroke-[1.6] shrink-0" />
                <div className="min-w-0">
                  <p className="text-[17px] text-slate-900 dark:text-white">Web Search</p>
                  <p className="text-[13.5px] text-slate-500 dark:text-[#787A82] mt-0.5">
                    Automatic Search
                  </p>
                </div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={settings.webSearchEnabled}
                aria-label="Automatic Web Search"
                onClick={() =>
                  onUpdateSettings({ webSearchEnabled: !settings.webSearchEnabled })
                }
                className={`relative w-[54px] h-[30px] rounded-full transition-colors shrink-0 ${
                  settings.webSearchEnabled
                    ? 'bg-[#F04E17]'
                    : 'bg-slate-300 dark:bg-[#2F3036]'
                }`}
              >
                <span
                  className={`absolute top-[3px] w-6 h-6 rounded-full bg-white shadow transition-transform ${
                    settings.webSearchEnabled ? 'left-[27px]' : 'left-[3px]'
                  }`}
                />
              </button>
            </div>

            {/* 5. Chat */}
            <button
              type="button"
              onClick={() => setSubView('chat')}
              className="w-full py-4 px-1 flex items-center justify-between gap-4 text-left hover:bg-slate-50 dark:hover:bg-white/[0.02] transition-colors"
            >
              <div className="flex items-center gap-4 min-w-0">
                <MessageSquareText className="w-5 h-5 text-slate-500 dark:text-[#8E8E93] stroke-[1.6] shrink-0" />
                <div className="min-w-0">
                  <p className="text-[17px] text-slate-900 dark:text-white">Chat</p>
                  <p className="text-[13.5px] text-slate-500 dark:text-[#787A82] mt-0.5">
                    System Instructions, Response Style
                  </p>
                </div>
              </div>
              <ChevronRight className="w-4 h-4 text-slate-400 dark:text-[#636366] shrink-0" />
            </button>

            {/* 6. Privacy */}
            <button
              type="button"
              onClick={() => setSubView('privacy')}
              className="w-full py-4 px-1 flex items-center justify-between gap-4 text-left hover:bg-slate-50 dark:hover:bg-white/[0.02] transition-colors"
            >
              <div className="flex items-center gap-4 min-w-0">
                <Lock className="w-5 h-5 text-slate-500 dark:text-[#8E8E93] stroke-[1.6] shrink-0" />
                <div className="min-w-0">
                  <p className="text-[17px] text-slate-900 dark:text-white">Privacy</p>
                  <p className="text-[13.5px] text-slate-500 dark:text-[#787A82] mt-0.5">
                    Data Storage, Clear History
                  </p>
                </div>
              </div>
              <ChevronRight className="w-4 h-4 text-slate-400 dark:text-[#636366] shrink-0" />
            </button>

            {/* 7. Voice */}
            <button
              type="button"
              onClick={() => setSubView('voice')}
              className="w-full py-4 px-1 flex items-center justify-between gap-4 text-left hover:bg-slate-50 dark:hover:bg-white/[0.02] transition-colors"
            >
              <div className="flex items-center gap-4 min-w-0">
                <Volume2 className="w-5 h-5 text-slate-500 dark:text-[#8E8E93] stroke-[1.6] shrink-0" />
                <div className="min-w-0">
                  <p className="text-[17px] text-slate-900 dark:text-white">Voice</p>
                  <p className="text-[13.5px] text-slate-500 dark:text-[#787A82] mt-0.5">
                    Voice Language, Read Aloud
                  </p>
                </div>
              </div>
              <ChevronRight className="w-4 h-4 text-slate-400 dark:text-[#636366] shrink-0" />
            </button>

            {/* 8. About */}
            <button
              type="button"
              onClick={onOpenAbout}
              className="w-full py-4 px-1 flex items-center justify-between gap-4 text-left hover:bg-slate-50 dark:hover:bg-white/[0.02] transition-colors"
            >
              <div className="flex items-center gap-4 min-w-0">
                <Info className="w-5 h-5 text-slate-500 dark:text-[#8E8E93] stroke-[1.6] shrink-0" />
                <div className="min-w-0">
                  <p className="text-[17px] text-slate-900 dark:text-white">About</p>
                  <p className="text-[13.5px] text-slate-500 dark:text-[#787A82] mt-0.5">
                    Version & Licenses
                  </p>
                </div>
              </div>
              <ChevronRight className="w-4 h-4 text-slate-400 dark:text-[#636366] shrink-0" />
            </button>
          </div>
        )}

        {/* Sub-view: General */}
        {subView === 'general' && (
          <div className="space-y-6 pt-2">
            <div>
              <p className="text-sm font-medium text-slate-700 dark:text-[#D1D5DB] mb-2.5">
                Interface Language
              </p>
              <div className="grid grid-cols-2 gap-3">
                {[
                  { id: 'en' as const, label: 'English' },
                  { id: 'bn' as const, label: 'বাংলা (Bengali)' },
                ].map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => onUpdateSettings({ language: opt.id })}
                    className={`min-h-[48px] px-4 rounded-xl border text-sm font-medium transition-colors ${
                      settings.language === opt.id
                        ? 'border-[#F25420] bg-[#F25420]/10 text-slate-900 dark:text-white'
                        : 'border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#1A1B1F] text-slate-600 dark:text-[#9CA3AF]'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <p className="text-sm font-medium text-slate-700 dark:text-[#D1D5DB] mb-2.5">
                Appearance Theme
              </p>
              <div className="grid grid-cols-2 gap-3">
                {[
                  { id: 'dark' as const, label: 'Dark (Default)' },
                  { id: 'light' as const, label: 'Light' },
                ].map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => onUpdateSettings({ theme: opt.id })}
                    className={`min-h-[48px] px-4 rounded-xl border text-sm font-medium transition-colors ${
                      settings.theme === opt.id
                        ? 'border-[#F25420] bg-[#F25420]/10 text-slate-900 dark:text-white'
                        : 'border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#1A1B1F] text-slate-600 dark:text-[#9CA3AF]'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <p className="text-sm font-medium text-slate-700 dark:text-[#D1D5DB] mb-2.5">
                Platform Display Mode (Website / PWA / Native App)
              </p>
              <div className="grid grid-cols-3 gap-2.5">
                {(
                  [
                    { id: 'website', label: '1. Website' },
                    { id: 'pwa', label: '2. Web App / PWA' },
                    { id: 'native', label: '3. Native App' },
                  ] as Array<{ id: PlatformMode; label: string }>
                ).map((mode) => {
                  const currentMode = settings.platformMode ?? 'native';
                  return (
                    <button
                      key={mode.id}
                      type="button"
                      onClick={() => onUpdateSettings({ platformMode: mode.id })}
                      className={`min-h-[46px] px-2.5 rounded-xl border text-xs font-medium transition-colors ${
                        currentMode === mode.id
                          ? 'border-[#F25420] bg-[#F25420]/10 text-slate-900 dark:text-white'
                          : 'border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#1A1B1F] text-slate-600 dark:text-[#9CA3AF]'
                      }`}
                    >
                      {mode.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="pt-1">
              <PWAInstallButton language={settings.language} />
            </div>
          </div>
        )}

        {/* Sub-view: Chat */}
        {subView === 'chat' && (
          <div className="space-y-6 pt-2">
            <div>
              <p className="text-sm font-medium text-slate-700 dark:text-[#D1D5DB] mb-2.5">
                Response Style
              </p>
              <div className="grid grid-cols-3 gap-2.5">
                {(['concise', 'balanced', 'detailed'] as ResponseStyle[]).map((style) => (
                  <button
                    key={style}
                    type="button"
                    onClick={() => onUpdateSettings({ responseStyle: style })}
                    className={`min-h-[44px] px-3 rounded-xl border text-sm font-medium capitalize transition-colors ${
                      settings.responseStyle === style
                        ? 'border-[#F25420] bg-[#F25420]/10 text-slate-900 dark:text-white'
                        : 'border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#1A1B1F] text-slate-600 dark:text-[#9CA3AF]'
                    }`}
                  >
                    {style}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label
                htmlFor="ms-system-instructions"
                className="block text-sm font-medium text-slate-700 dark:text-[#D1D5DB] mb-2"
              >
                System Instructions
              </label>
              <textarea
                id="ms-system-instructions"
                rows={5}
                value={settings.systemInstructions}
                onChange={(e) =>
                  onUpdateSettings({ systemInstructions: e.target.value })
                }
                className="w-full p-3.5 rounded-2xl bg-slate-100 dark:bg-[#1A1B1F] border border-slate-200 dark:border-white/10 text-sm text-slate-900 dark:text-white focus:outline-none focus:border-[#F25420]"
              />
            </div>
          </div>
        )}

        {/* Sub-view: Privacy */}
        {subView === 'privacy' && (
          <div className="space-y-4 pt-2">
            <div className="p-4 rounded-2xl bg-slate-50 dark:bg-[#1A1B1F] border border-slate-200 dark:border-white/[0.08] flex items-center justify-between">
              <div>
                <p className="text-[15.5px] font-medium text-slate-900 dark:text-white">
                  Local Data Storage
                </p>
                <p className="text-xs text-slate-500 dark:text-[#8E8E93] mt-0.5">
                  Conversations and preferences stored locally in your browser
                </p>
              </div>
              <span className="font-mono text-sm text-slate-700 dark:text-[#D1D5DB] tabular-nums">
                {estimateStorageUsageKB()} KB
              </span>
            </div>

            <button
              type="button"
              onClick={onExportData}
              className="w-full min-h-[52px] px-4 rounded-2xl bg-slate-100 dark:bg-[#232428] hover:bg-slate-200 dark:hover:bg-[#2C2D33] flex items-center justify-between text-sm font-medium text-slate-900 dark:text-white transition-colors"
            >
              <span className="inline-flex items-center gap-3">
                <Download className="w-4 h-4 text-[#F25420]" />
                Export Chat History (JSON)
              </span>
              <ChevronRight className="w-4 h-4 text-slate-400" />
            </button>

            <div className="p-4 rounded-2xl border border-red-500/25 bg-red-500/[0.05] space-y-3">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <p className="text-[15.5px] font-medium text-red-600 dark:text-red-400">
                    Clear Chat History
                  </p>
                  <p className="text-xs text-slate-500 dark:text-[#9CA3AF] mt-0.5">
                    Permanently removes all saved chats and bookmarks from this device.
                  </p>
                </div>
                {!confirmClear && (
                  <button
                    type="button"
                    onClick={() => setConfirmClear(true)}
                    className="px-4 py-2 rounded-xl bg-red-500/15 hover:bg-red-500/25 text-red-600 dark:text-red-300 text-xs font-medium inline-flex items-center gap-1.5"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Clear
                  </button>
                )}
              </div>

              {confirmClear && (
                <div className="flex items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      onClearHistory();
                      setConfirmClear(false);
                    }}
                    className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-medium"
                  >
                    Confirm Clear All
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmClear(false)}
                    className="px-4 py-2 rounded-xl bg-slate-200 dark:bg-white/10 text-slate-700 dark:text-[#D1D5DB] text-xs font-medium"
                  >
                    Cancel
                  </button>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Sub-view: Voice */}
        {subView === 'voice' && (
          <div className="space-y-6 pt-2">
            <div>
              <p className="text-sm font-medium text-slate-700 dark:text-[#D1D5DB] mb-2.5">
                Live Voice & TTS Persona
              </p>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                {VOICE_PRESETS.map((voice) => (
                  <button
                    key={voice}
                    type="button"
                    onClick={() => onUpdateSettings({ voicePreset: voice })}
                    className={`min-h-[44px] px-3 rounded-xl border text-sm font-medium transition-colors ${
                      settings.voicePreset === voice
                        ? 'border-[#F25420] bg-[#F25420]/10 text-slate-900 dark:text-white'
                        : 'border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#1A1B1F] text-slate-600 dark:text-[#9CA3AF]'
                    }`}
                  >
                    {voice}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label
                htmlFor="ms-voice-lang"
                className="block text-sm font-medium text-slate-700 dark:text-[#D1D5DB] mb-2"
              >
                Voice Recognition Language
              </label>
              <select
                id="ms-voice-lang"
                value={settings.voiceLanguage}
                onChange={(e) =>
                  onUpdateSettings({
                    voiceLanguage: e.target.value as AppSettings['voiceLanguage'],
                  })
                }
                className="w-full h-[46px] px-3.5 rounded-xl bg-slate-100 dark:bg-[#1A1B1F] border border-slate-200 dark:border-white/10 text-sm text-slate-900 dark:text-white focus:outline-none focus:border-[#F25420]"
              >
                <option value="auto">Auto Detect (English / বাংলা)</option>
                <option value="en-US">English (US)</option>
                <option value="bn-BD">বাংলা (Bangladesh)</option>
              </select>
            </div>

            <div className="flex items-center justify-between p-4 rounded-2xl bg-slate-50 dark:bg-[#1A1B1F] border border-slate-200 dark:border-white/[0.08]">
              <div>
                <p className="text-[15.5px] font-medium text-slate-900 dark:text-white">
                  Auto Read Aloud
                </p>
                <p className="text-xs text-slate-500 dark:text-[#8E8E93] mt-0.5">
                  Automatically speak completed AI answers via TTS
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={settings.readAloud}
                aria-label="Toggle Auto Read Aloud"
                onClick={() => onUpdateSettings({ readAloud: !settings.readAloud })}
                className={`relative w-[52px] h-[28px] rounded-full transition-colors shrink-0 ${
                  settings.readAloud ? 'bg-[#F04E17]' : 'bg-slate-300 dark:bg-[#2F3036]'
                }`}
              >
                <span
                  className={`absolute top-[2px] w-6 h-6 rounded-full bg-white shadow transition-transform ${
                    settings.readAloud ? 'left-[26px]' : 'left-[2px]'
                  }`}
                />
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
