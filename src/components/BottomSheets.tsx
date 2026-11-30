import React, { useEffect } from 'react';
import {
  ArrowUpRight,
  AudioLines,
  Check,
  FileText,
  Image as ImageIcon,
  Sparkles,
  X,
} from 'lucide-react';
import type { ModelTierId, SourceItem } from '../types';
import { MODEL_OPTIONS } from '../utils/chatLogic';

interface SheetShellProps {
  isOpen: boolean;
  onClose: () => void;
  ariaLabel: string;
  children: React.ReactNode;
}

const SheetShell: React.FC<SheetShellProps> = ({
  isOpen,
  onClose,
  ariaLabel,
  children,
}) => {
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={ariaLabel}
      className="absolute inset-0 z-50 flex items-end justify-center"
    >
      <button
        type="button"
        aria-label="Close overlay"
        onClick={onClose}
        className="absolute inset-0 bg-black/45"
      />
      <div className="relative z-10 w-full bg-white dark:bg-[#1E1F24] text-slate-900 dark:text-[#F3F4F6] rounded-t-[28px] border-t border-slate-200 dark:border-white/[0.08] shadow-2xl px-5 pt-3 pb-7">
        {/* Centered drag handle matching Mockups 3, 5, 6 */}
        <div
          aria-hidden="true"
          className="w-10 h-1 rounded-full bg-slate-300 dark:bg-white/25 mx-auto mb-4"
        />
        {children}
      </div>
    </div>
  );
};

/* ---------- 1. Select Model Bottom Sheet (Mockup 3) ---------- */

interface SelectModelSheetProps {
  isOpen: boolean;
  selectedModel: ModelTierId;
  onSelect: (model: ModelTierId) => void;
  onClose: () => void;
}

export const SelectModelSheet: React.FC<SelectModelSheetProps> = ({
  isOpen,
  selectedModel,
  onSelect,
  onClose,
}) => {
  return (
    <SheetShell isOpen={isOpen} onClose={onClose} ariaLabel="Select Model">
      <h2 className="font-display text-center text-[18px] font-normal text-slate-800 dark:text-[#E5E7EB] mb-4">
        Select Model
      </h2>
      <div className="space-y-3">
        {MODEL_OPTIONS.map((opt) => {
          const active = opt.id === selectedModel;
          return (
            <button
              key={opt.id}
              type="button"
              onClick={() => {
                onSelect(opt.id);
                onClose();
              }}
              aria-pressed={active}
              className={`w-full min-h-[76px] px-4 py-3.5 rounded-2xl flex items-center justify-between gap-3 text-left transition-all border ${
                active
                  ? 'border-[#E9531E] bg-[#E9531E]/[0.05] dark:bg-[#232429] shadow-[0_0_24px_rgba(233,83,30,0.12)]'
                  : 'border-slate-200 dark:border-white/[0.08] bg-slate-50 dark:bg-[#232429]/75 hover:bg-slate-100 dark:hover:bg-[#28292F]'
              }`}
            >
              <div className="min-w-0">
                <div className="flex items-center gap-2.5">
                  <span className="font-display text-[17px] font-medium text-slate-900 dark:text-white">
                    {opt.name}
                  </span>
                  {opt.badge && (
                    <span className="px-2 py-0.5 text-[11px] font-normal rounded-md bg-slate-200 dark:bg-white/[0.08] text-slate-600 dark:text-[#9CA3AF] whitespace-nowrap">
                      {opt.badge}
                    </span>
                  )}
                </div>
                <p className="text-[13.5px] text-slate-500 dark:text-[#8E8E93] mt-0.5">
                  {opt.subtitle}
                </p>
              </div>
              {active ? (
                <span className="w-6 h-6 rounded-full bg-[#F25420] text-[#111113] flex items-center justify-center shrink-0">
                  <Check className="w-3.5 h-3.5 stroke-[2.8]" />
                </span>
              ) : (
                <span className="w-6 h-6 rounded-full border border-slate-300 dark:border-white/20 shrink-0" />
              )}
            </button>
          );
        })}
      </div>
    </SheetShell>
  );
};

/* ---------- 2. Plus (+) Action Bottom Sheet (Mockup 6) ---------- */

interface PlusMenuSheetProps {
  isOpen: boolean;
  onClose: () => void;
  onUploadImage: () => void;
  onUploadFile: () => void;
  onOpenLiveVoice: () => void;
  onDeepResearchClick: () => void;
  isMiniModel: boolean;
}

export const PlusMenuSheet: React.FC<PlusMenuSheetProps> = ({
  isOpen,
  onClose,
  onUploadImage,
  onUploadFile,
  onOpenLiveVoice,
  onDeepResearchClick,
}) => {
  return (
    <SheetShell isOpen={isOpen} onClose={onClose} ariaLabel="Attachment and Mode Actions">
      <div className="divide-y divide-slate-200/80 dark:divide-white/[0.07]">
        <button
          type="button"
          onClick={() => {
            onClose();
            onUploadImage();
          }}
          className="w-full min-h-[56px] px-2 flex items-center gap-4 text-left hover:bg-slate-100 dark:hover:bg-white/[0.04] rounded-xl transition-colors"
        >
          <ImageIcon className="w-5 h-5 text-slate-500 dark:text-[#A1A1AA] stroke-[1.6] shrink-0" />
          <span className="text-[16.5px] text-slate-900 dark:text-[#F3F4F6] flex-1">
            Upload Image
          </span>
        </button>

        <button
          type="button"
          onClick={() => {
            onClose();
            onUploadFile();
          }}
          className="w-full min-h-[56px] px-2 flex items-center gap-4 text-left hover:bg-slate-100 dark:hover:bg-white/[0.04] rounded-xl transition-colors"
        >
          <FileText className="w-5 h-5 text-slate-500 dark:text-[#A1A1AA] stroke-[1.6] shrink-0" />
          <span className="text-[16.5px] text-slate-900 dark:text-[#F3F4F6] flex-1">
            Upload File
          </span>
        </button>

        <button
          type="button"
          onClick={() => {
            onClose();
            onOpenLiveVoice();
          }}
          className="w-full min-h-[56px] px-2 flex items-center gap-4 text-left hover:bg-slate-100 dark:hover:bg-white/[0.04] rounded-xl transition-colors"
        >
          <AudioLines className="w-5 h-5 text-[#F25420] stroke-[1.8] shrink-0" />
          <span className="text-[16.5px] text-[#D95B26] dark:text-[#F4B898] font-normal">
            Live Voice Conversation
          </span>
        </button>

        <button
          type="button"
          onClick={() => {
            onClose();
            onDeepResearchClick();
          }}
          className="w-full min-h-[56px] px-2 flex items-center justify-between gap-3 text-left hover:bg-slate-100 dark:hover:bg-white/[0.04] rounded-xl transition-colors"
        >
          <span className="flex items-center gap-4">
            <Sparkles className="w-5 h-5 text-slate-400 dark:text-[#7E8088] stroke-[1.6] shrink-0" />
            <span className="text-[16.5px] text-slate-500 dark:text-[#8E8E93]">
              Deep Research
            </span>
          </span>
          <span className="px-3 py-1 rounded-full text-[11.5px] font-normal bg-slate-200 dark:bg-white/[0.1] text-slate-500 dark:text-[#A1A1AA] whitespace-nowrap">
            Coming Soon
          </span>
        </button>
      </div>
    </SheetShell>
  );
};

/* ---------- 3. Sources Bottom Sheet (Mockup 5) ---------- */

interface SourcesSheetProps {
  isOpen: boolean;
  sources: SourceItem[];
  onClose: () => void;
}

export const SourcesSheet: React.FC<SourcesSheetProps> = ({
  isOpen,
  sources,
  onClose,
}) => {
  return (
    <SheetShell isOpen={isOpen} onClose={onClose} ariaLabel="Web Search Sources">
      <div className="flex items-center justify-between mb-4">
        <h2 className="font-display text-[21px] font-medium text-slate-900 dark:text-white">
          Sources
        </h2>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close sources"
          className="w-8 h-8 rounded-full bg-slate-200 dark:bg-white/10 text-slate-600 dark:text-[#D1D5DB] flex items-center justify-center hover:bg-slate-300 dark:hover:bg-white/20 transition-colors"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {sources.length === 0 ? (
        <p className="py-6 text-center text-sm text-slate-500 dark:text-[#8E8E93]">
          No external web sources were cited for this response.
        </p>
      ) : (
        <div className="space-y-2.5 max-h-[52vh] overflow-y-auto pr-0.5">
          {sources.map((src, idx) => (
            <a
              key={`${src.url}-${idx}`}
              href={src.url}
              target="_blank"
              rel="noopener noreferrer"
              className="group flex items-center justify-between gap-3 px-4 py-3.5 rounded-2xl bg-slate-100 dark:bg-[#2E2F36] hover:bg-slate-200/80 dark:hover:bg-[#373840] border border-slate-200/60 dark:border-white/[0.06] transition-colors"
            >
              <div className="min-w-0">
                <p className="text-[15.5px] font-normal text-slate-900 dark:text-white truncate group-hover:text-[#F25420] transition-colors">
                  {src.title}
                </p>
                <p className="text-[13px] text-slate-500 dark:text-[#8E8E93] truncate mt-0.5">
                  {src.domain}
                </p>
              </div>
              <ArrowUpRight className="w-4 h-4 text-slate-400 dark:text-[#A1A1AA] group-hover:text-[#F25420] shrink-0 transition-colors" />
            </a>
          ))}
        </div>
      )}
    </SheetShell>
  );
};
