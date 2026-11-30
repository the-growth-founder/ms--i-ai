import React from 'react';
import { Globe, Monitor, Plus, Smartphone } from 'lucide-react';
import type { AppView, PlatformMode } from '../types';
import { MsLogo } from './MsLogo';
import { PWAInstallButton } from './PWAInstallButton';

interface NavigationDrawerProps {
  isOpen: boolean;
  activeView: AppView;
  platformMode: PlatformMode;
  onChangePlatformMode: (mode: PlatformMode) => void;
  onClose: () => void;
  onNewChat: () => void;
  onNavigate: (view: AppView) => void;
  language: 'en' | 'bn';
}

interface NavRow {
  id: AppView;
  labelEn: string;
  labelBn: string;
  showDotWhenActive?: boolean;
}

const NAV_ROWS: NavRow[] = [
  { id: 'history', labelEn: 'Chat History', labelBn: 'চ্যাট হিস্ট্রি' },
  { id: 'saved', labelEn: 'Saved Items', labelBn: 'সংরক্ষিত আইটেম' },
  { id: 'model-preferences', labelEn: 'Model Preferences', labelBn: 'মডেল প্রেফারেন্স' },
  { id: 'settings', labelEn: 'Settings', labelBn: 'সেটিংস', showDotWhenActive: true },
  { id: 'account', labelEn: 'Account', labelBn: 'অ্যাকাউন্ট' },
  { id: 'about', labelEn: 'About MS-@i', labelBn: 'MS-@i সম্পর্কে' },
];

const PLATFORM_MODES: Array<{
  id: PlatformMode;
  label: string;
  icon: React.FC<{ className?: string }>;
}> = [
  { id: 'website', label: 'Website', icon: Monitor },
  { id: 'pwa', label: 'PWA', icon: Globe },
  { id: 'native', label: 'Native', icon: Smartphone },
];

export const NavigationDrawer: React.FC<NavigationDrawerProps> = ({
  isOpen,
  activeView,
  platformMode,
  onChangePlatformMode,
  onClose,
  onNewChat,
  onNavigate,
  language,
}) => {
  if (!isOpen) return null;

  const isSettingsHighlighted =
    activeView === 'settings' ||
    activeView === 'admin' ||
    activeView === 'admin-connections' ||
    activeView === 'admin-connect-api' ||
    activeView === 'chat';

  const handleSelect = (view: AppView) => {
    onNavigate(view);
    onClose();
  };

  const handleNewChat = () => {
    onNewChat();
    onClose();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Navigation Drawer"
      className="absolute inset-0 z-40 flex"
    >
      {/* Dimmed backdrop on the right side matching Mockup 13 */}
      <button
        type="button"
        aria-label="Close navigation menu"
        onClick={onClose}
        className="absolute inset-0 bg-black/55 backdrop-blur-[2px]"
      />

      {/* Left slide-over panel */}
      <aside className="relative z-10 w-[77%] max-w-[320px] h-full bg-white dark:bg-[#121214] text-slate-900 dark:text-[#E5E7EB] border-r border-slate-200 dark:border-white/[0.06] shadow-2xl flex flex-col select-none">
        {/* Top-left ms• logo */}
        <div className="px-6 pt-7 pb-5">
          <button
            type="button"
            onClick={() => handleSelect('chat')}
            aria-label="MS-@i Home"
            className="focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F25420] rounded-lg"
          >
            <MsLogo variant="symbol" size={26} />
          </button>
        </div>

        {/* Navigation items matching Mockup 13 */}
        <nav aria-label="Main navigation" className="flex-1 overflow-y-auto px-5">
          {/* + New Chat */}
          <div className="border-b border-slate-200/80 dark:border-white/[0.07] pb-3 mb-1">
            <button
              type="button"
              onClick={handleNewChat}
              className="w-full min-h-[48px] px-1 flex items-center gap-3 text-left text-[17px] font-normal text-slate-900 dark:text-[#F3F4F6] hover:opacity-90 transition-opacity"
            >
              <Plus className="w-5 h-5 stroke-[1.6] text-slate-700 dark:text-[#D1D5DB]" />
              <span>{language === 'bn' ? 'নতুন চ্যাট' : 'New Chat'}</span>
            </button>
          </div>

          {/* 6 Section rows matching Mockup 13 */}
          <ul className="divide-y divide-slate-200/60 dark:divide-white/[0.06]">
            {NAV_ROWS.map((row) => {
              const isActive =
                row.id === 'settings' ? isSettingsHighlighted : activeView === row.id;

              return (
                <li key={row.id} className="py-1">
                  <button
                    type="button"
                    onClick={() => handleSelect(row.id)}
                    aria-current={isActive ? 'page' : undefined}
                    className={`relative w-full min-h-[52px] px-3 flex items-center text-left text-[17px] transition-colors ${
                      isActive
                        ? 'text-slate-900 dark:text-white font-normal'
                        : 'text-slate-500 dark:text-[#7E8088] hover:text-slate-900 dark:hover:text-[#E5E7EB]'
                    }`}
                  >
                    {/* Signature vertical orange indicator bar on left edge (Mockup 13) */}
                    {isActive && (
                      <span
                        aria-hidden="true"
                        className="absolute -left-2 top-1/2 -translate-y-1/2 w-[3px] h-[22px] rounded-full bg-[#F25420]"
                      />
                    )}
                    <span className="inline-flex items-start gap-1">
                      <span>{language === 'bn' ? row.labelBn : row.labelEn}</span>
                      {row.showDotWhenActive && (
                        <span
                          aria-hidden="true"
                          className="mt-0.5 w-[6px] h-[6px] rounded-full bg-[#F25420]"
                        />
                      )}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </nav>

        {/* Bottom Multi-Platform Switcher (Website / PWA / Native App) + PWA Install Button */}
        <div className="px-4 pb-5 pt-3 border-t border-slate-200/70 dark:border-white/[0.06] space-y-2.5">
          <div className="grid grid-cols-3 p-1 rounded-xl bg-slate-100 dark:bg-[#1C1D22] border border-slate-200 dark:border-white/[0.06]">
            {PLATFORM_MODES.map((m) => {
              const Icon = m.icon;
              const active = platformMode === m.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => onChangePlatformMode(m.id)}
                  className={`py-1.5 px-2 rounded-lg text-[11.5px] inline-flex items-center justify-center gap-1 transition-all ${
                    active
                      ? 'bg-[#F25420] text-white font-medium shadow-xs'
                      : 'text-slate-500 dark:text-[#8E8E93] hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  <Icon className="w-3 h-3 shrink-0" />
                  <span>{m.label}</span>
                </button>
              );
            })}
          </div>

          <PWAInstallButton language={language} />
        </div>
      </aside>
    </div>
  );
};
