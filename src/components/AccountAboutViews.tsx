import React from 'react';
import { ArrowLeft, ChevronRight, Download, Shield } from 'lucide-react';
import { MsLogo } from './MsLogo';

interface AccountViewProps {
  conversationCount: number;
  savedCount: number;
  onBack: () => void;
  onOpenAdmin: () => void;
  onExportData: () => void;
}

export const AccountView: React.FC<AccountViewProps> = ({
  conversationCount,
  savedCount,
  onBack,
  onOpenAdmin,
  onExportData,
}) => {
  return (
    <div className="flex flex-col h-full bg-white dark:bg-[#0F0F10] text-slate-900 dark:text-[#F3F4F6] overflow-y-auto">
      <div className="mx-auto w-full max-w-[640px] px-4 md:px-6 pt-5 pb-10">
        <header className="relative flex items-center justify-center h-[52px] mb-5">
          <button
            type="button"
            onClick={onBack}
            aria-label="Back to chat"
            className="absolute left-0 min-w-[44px] min-h-[44px] -ml-2 inline-flex items-center justify-center rounded-xl text-slate-500 dark:text-[#9CA3AF] hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/[0.06] transition-colors"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <h1 className="font-display text-[22px] font-medium tracking-tight text-slate-900 dark:text-white">
            Account
          </h1>
        </header>

        <div className="rounded-2xl bg-slate-50 dark:bg-[#17181B] border border-slate-200 dark:border-white/[0.08] p-5 flex items-center gap-4 mb-6">
          <MsLogo variant="icon" size={56} />
          <div className="min-w-0">
            <h2 className="font-display text-lg font-medium text-slate-900 dark:text-white">
              MS-@i Workspace
            </h2>
            <p className="text-sm text-slate-500 dark:text-[#8E8E93]">
              Personal Studio • {conversationCount} chats · {savedCount} saved
            </p>
          </div>
        </div>

        <div className="rounded-2xl bg-slate-50 dark:bg-[#17181B] border border-slate-200 dark:border-white/[0.08] divide-y divide-slate-200 dark:divide-white/[0.07]">
          <button
            type="button"
            onClick={onOpenAdmin}
            className="w-full p-4 flex items-center justify-between gap-3 text-left hover:bg-slate-100 dark:hover:bg-white/[0.03] transition-colors"
          >
            <div className="flex items-center gap-3.5">
              <Shield className="w-5 h-5 text-[#F25420]" />
              <div>
                <p className="text-[16px] text-slate-900 dark:text-white">Admin Panel</p>
                <p className="text-xs text-slate-500 dark:text-[#8E8E93]">
                  API connections, routing & audit logs
                </p>
              </div>
            </div>
            <ChevronRight className="w-4 h-4 text-slate-400" />
          </button>

          <button
            type="button"
            onClick={onExportData}
            className="w-full p-4 flex items-center justify-between gap-3 text-left hover:bg-slate-100 dark:hover:bg-white/[0.03] transition-colors"
          >
            <div className="flex items-center gap-3.5">
              <Download className="w-5 h-5 text-slate-500 dark:text-[#9CA3AF]" />
              <div>
                <p className="text-[16px] text-slate-900 dark:text-white">
                  Export Workspace Data
                </p>
                <p className="text-xs text-slate-500 dark:text-[#8E8E93]">
                  Download all conversations as JSON
                </p>
              </div>
            </div>
            <ChevronRight className="w-4 h-4 text-slate-400" />
          </button>
        </div>
      </div>
    </div>
  );
};

interface AboutViewProps {
  onBack: () => void;
}

export const AboutView: React.FC<AboutViewProps> = ({ onBack }) => {
  return (
    <div className="flex flex-col h-full bg-white dark:bg-[#0F0F10] text-slate-900 dark:text-[#F3F4F6] overflow-y-auto">
      <div className="mx-auto w-full max-w-[640px] px-4 md:px-6 pt-5 pb-10">
        <header className="relative flex items-center justify-center h-[52px] mb-6">
          <button
            type="button"
            onClick={onBack}
            aria-label="Back to chat"
            className="absolute left-0 min-w-[44px] min-h-[44px] -ml-2 inline-flex items-center justify-center rounded-xl text-slate-500 dark:text-[#9CA3AF] hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/[0.06] transition-colors"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <h1 className="font-display text-[22px] font-medium tracking-tight text-slate-900 dark:text-white">
            About MS-@i
          </h1>
        </header>

        {/* Brand Showcase matching Mockup 4 */}
        <div className="rounded-3xl bg-slate-50 dark:bg-[#17181B] border border-slate-200 dark:border-white/[0.08] p-8 flex flex-col items-center text-center mb-6">
          <MsLogo variant="icon" size={76} className="mb-5" />
          <MsLogo variant="wordmark" size={32} />
          <p className="mt-3 text-sm text-slate-500 dark:text-[#8E8E93] max-w-sm leading-relaxed">
            Fast, focused AI chat with automatic web search, high-depth reasoning, multimodal image & PDF analysis, and real-time voice conversation.
          </p>
        </div>

        <div className="rounded-2xl bg-slate-50 dark:bg-[#17181B] border border-slate-200 dark:border-white/[0.08] divide-y divide-slate-200 dark:divide-white/[0.07] text-sm">
          <div className="p-4 flex items-center justify-between gap-4">
            <span className="text-slate-500 dark:text-[#8E8E93] shrink-0">Application</span>
            <span className="text-slate-900 dark:text-white font-medium text-right">MS-@i Web</span>
          </div>
          <div className="p-4 flex items-center justify-between gap-4">
            <span className="text-slate-500 dark:text-[#8E8E93] shrink-0">Languages</span>
            <span className="text-slate-900 dark:text-white text-right">English, বাংলা</span>
          </div>
          <div className="p-4 flex items-center justify-between gap-4">
            <span className="text-slate-500 dark:text-[#8E8E93] shrink-0">Capabilities</span>
            <span className="text-slate-900 dark:text-white text-right">
              Thinking, Search, Vision, Voice
            </span>
          </div>
          <div className="p-4 flex items-center justify-between gap-4">
            <span className="text-slate-500 dark:text-[#8E8E93] shrink-0">Security</span>
            <span className="text-emerald-600 dark:text-[#4ADE80] text-right">
              Server-side encrypted proxy
            </span>
          </div>
        </div>
      </div>
    </div>
  );
};
