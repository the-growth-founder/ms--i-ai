import React from 'react';
import { ArrowLeft, Star } from 'lucide-react';
import type { AppSettings, ModelTierId } from '../types';
import { getModelOption, MODEL_OPTIONS } from '../utils/chatLogic';
import { MsLogo } from './MsLogo';

interface ModelPreferencesViewProps {
  settings: AppSettings;
  onBack: () => void;
  onSelectDefaultModel: (modelId: ModelTierId) => void;
  onToggleWebSearch: () => void;
  onToggleUrlCrawl: () => void;
}

/**
 * Exact Model Preferences screen matching Mockup 11:
 * - Header: Left back arrow ←, Center ms•-@i
 * - Title: "Model Preferences"
 * - DEFAULT MODEL card: Active model name on left, [Primary] pill + orange dot ● on right
 * - AI MODELS grouped 3-row card:
 *   ★ MS-@i Ultra / ☆ MS-@i Fast / ☆ MS-@i Mini with Available ● on right
 * - SEARCH API card: "Tavily Search" / "Primary provider" — green "Connected ●"
 * - CRAWL API card: "Firecrawl" / "Webpage extraction" — green "Connected ●"
 */
export const ModelPreferencesView: React.FC<ModelPreferencesViewProps> = ({
  settings,
  onBack,
  onSelectDefaultModel,
  onToggleWebSearch,
  onToggleUrlCrawl,
}) => {
  const activeModel = getModelOption(settings.defaultModel);

  return (
    <div className="flex flex-col h-full bg-white dark:bg-[#0F0F10] text-slate-900 dark:text-[#F3F4F6] overflow-y-auto">
      <div className="mx-auto w-full px-5 pt-4 pb-8">
        {/* Top Bar matching Mockup 11: Back arrow left, ms•-@i centered */}
        <header className="relative flex items-center justify-center h-[48px] mb-4">
          <button
            type="button"
            onClick={onBack}
            aria-label="Back"
            className="absolute left-0 min-w-[40px] min-h-[40px] -ml-2 inline-flex items-center justify-center rounded-xl text-slate-500 dark:text-[#9CA3AF] hover:text-slate-900 dark:hover:text-white transition-colors"
          >
            <ArrowLeft className="w-5 h-5 stroke-[1.7]" />
          </button>
          <MsLogo variant="compact" size={24} />
        </header>

        <h1 className="font-display text-[28px] font-medium tracking-tight text-slate-900 dark:text-white mb-5">
          Model Preferences
        </h1>

        {/* DEFAULT MODEL Section (Mockup 11) */}
        <section className="mb-5">
          <h2 className="text-[11.5px] font-medium tracking-[0.06em] text-slate-500 dark:text-[#787A82] mb-2">
            DEFAULT MODEL
          </h2>
          <div className="px-4 py-3.5 rounded-2xl bg-slate-100 dark:bg-[#2C2D33] border border-slate-200 dark:border-white/[0.06] flex items-center justify-between gap-3">
            <span className="text-[17px] font-normal text-slate-900 dark:text-white">
              {activeModel.name}
            </span>
            <div className="flex items-center gap-2.5 shrink-0">
              <span className="px-3 py-0.5 rounded-full bg-slate-200 dark:bg-white/[0.12] text-[12px] font-normal text-slate-700 dark:text-[#E5E7EB]">
                Primary
              </span>
              <span
                aria-hidden="true"
                className="w-2 h-2 rounded-full bg-[#F25420]"
              />
            </div>
          </div>
        </section>

        {/* AI MODELS Grouped List with Star Selector (Mockup 11) */}
        <section className="mb-5">
          <h2 className="text-[11.5px] font-medium tracking-[0.06em] text-slate-500 dark:text-[#787A82] mb-2">
            AI MODELS
          </h2>
          <div className="rounded-2xl bg-slate-50 dark:bg-[#16171A] border border-slate-200 dark:border-white/[0.08] divide-y divide-slate-200 dark:divide-white/[0.07] overflow-hidden">
            {MODEL_OPTIONS.map((model) => {
              const isPrimary = settings.defaultModel === model.id;
              return (
                <button
                  key={model.id}
                  type="button"
                  onClick={() => onSelectDefaultModel(model.id)}
                  aria-pressed={isPrimary}
                  className="w-full px-4 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-slate-100 dark:hover:bg-white/[0.03] transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <Star
                      className={`w-[18px] h-[18px] shrink-0 transition-colors ${
                        isPrimary
                          ? 'text-[#F25420] fill-[#F25420]'
                          : 'text-slate-400 dark:text-[#787A82]'
                      }`}
                    />
                    <span className="text-[16.5px] text-slate-900 dark:text-[#F3F4F6] font-normal truncate">
                      {model.name}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 shrink-0 text-[13px] text-slate-500 dark:text-[#8E8E93]">
                    <span>Available</span>
                    <span
                      aria-hidden="true"
                      className={`w-2 h-2 rounded-full ${
                        isPrimary ? 'bg-[#F25420]' : 'bg-slate-400 dark:bg-[#6E7078]'
                      }`}
                    />
                  </div>
                </button>
              );
            })}
          </div>
        </section>

        {/* SEARCH API Card (Exact match to Mockup 11: Tavily Search) */}
        <section className="mb-5">
          <h2 className="text-[11.5px] font-medium tracking-[0.06em] text-slate-500 dark:text-[#787A82] mb-2">
            SEARCH API
          </h2>
          <button
            type="button"
            onClick={onToggleWebSearch}
            className="w-full px-4 py-3.5 rounded-2xl bg-slate-100 dark:bg-[#2C2D33] hover:bg-slate-200/80 dark:hover:bg-[#33343B] border border-slate-200 dark:border-white/[0.06] flex items-center justify-between gap-3 text-left transition-colors"
          >
            <div>
              <p className="text-[16.5px] font-normal text-slate-900 dark:text-white">
                Tavily Search
              </p>
              <p className="text-[13px] text-slate-500 dark:text-[#8E8E93] mt-0.5">
                Primary provider
              </p>
            </div>
            <div
              className={`flex items-center gap-2 shrink-0 text-[13.5px] font-normal ${
                settings.webSearchEnabled
                  ? 'text-emerald-600 dark:text-[#34C759]'
                  : 'text-slate-500 dark:text-[#8E8E93]'
              }`}
            >
              <span>{settings.webSearchEnabled ? 'Connected' : 'Paused'}</span>
              <span
                aria-hidden="true"
                className={`w-2 h-2 rounded-full ${
                  settings.webSearchEnabled ? 'bg-[#34C759]' : 'bg-slate-400 dark:bg-[#6E7078]'
                }`}
              />
            </div>
          </button>
        </section>

        {/* CRAWL API Card (Exact match to Mockup 11: Firecrawl) */}
        <section>
          <h2 className="text-[11.5px] font-medium tracking-[0.06em] text-slate-500 dark:text-[#787A82] mb-2">
            CRAWL API
          </h2>
          <button
            type="button"
            onClick={onToggleUrlCrawl}
            className="w-full px-4 py-3.5 rounded-2xl bg-slate-100 dark:bg-[#2C2D33] hover:bg-slate-200/80 dark:hover:bg-[#33343B] border border-slate-200 dark:border-white/[0.06] flex items-center justify-between gap-3 text-left transition-colors"
          >
            <div>
              <p className="text-[16.5px] font-normal text-slate-900 dark:text-white">
                Firecrawl
              </p>
              <p className="text-[13px] text-slate-500 dark:text-[#8E8E93] mt-0.5">
                Webpage extraction
              </p>
            </div>
            <div
              className={`flex items-center gap-2 shrink-0 text-[13.5px] font-normal ${
                settings.urlCrawlEnabled
                  ? 'text-emerald-600 dark:text-[#34C759]'
                  : 'text-slate-500 dark:text-[#8E8E93]'
              }`}
            >
              <span>{settings.urlCrawlEnabled ? 'Connected' : 'Paused'}</span>
              <span
                aria-hidden="true"
                className={`w-2 h-2 rounded-full ${
                  settings.urlCrawlEnabled ? 'bg-[#34C759]' : 'bg-slate-400 dark:bg-[#6E7078]'
                }`}
              />
            </div>
          </button>
        </section>
      </div>
    </div>
  );
};
