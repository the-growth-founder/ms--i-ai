import React, { useState } from 'react';
import { ArrowLeft, Bookmark, Check, Copy, ExternalLink, Search, Trash2 } from 'lucide-react';
import type { SavedItem } from '../types';
import { formatRelativeDate } from '../utils/chatLogic';
import { MarkdownRenderer } from './MarkdownRenderer';
import { MsLogo } from './MsLogo';

interface SavedItemsViewProps {
  items: SavedItem[];
  onBack: () => void;
  onOpenConversation: (conversationId: string) => void;
  onRemoveSaved: (id: string) => void;
}

export const SavedItemsView: React.FC<SavedItemsViewProps> = ({
  items,
  onBack,
  onOpenConversation,
  onRemoveSaved,
}) => {
  const [query, setQuery] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const filtered = query.trim()
    ? items.filter(
        (it) =>
          it.content.toLowerCase().includes(query.toLowerCase()) ||
          it.conversationTitle.toLowerCase().includes(query.toLowerCase())
      )
    : items;

  const handleCopy = (item: SavedItem) => {
    navigator.clipboard?.writeText(item.content).catch(() => {});
    setCopiedId(item.id);
    setTimeout(() => setCopiedId(null), 1600);
  };

  return (
    <div className="flex flex-col h-full bg-white dark:bg-[#0F0F10] text-slate-900 dark:text-[#F3F4F6] overflow-y-auto">
      <div className="mx-auto w-full max-w-[680px] px-4 md:px-6 pt-6 pb-10">
        <div className="space-y-3 mb-5">
          <MsLogo variant="symbol" size={26} />
          <div>
            <button
              type="button"
              onClick={onBack}
              aria-label="Back to chat"
              className="min-w-[40px] min-h-[40px] -ml-2 inline-flex items-center justify-center rounded-xl text-slate-500 dark:text-[#9CA3AF] hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/[0.06] transition-colors"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
          </div>
          <h1 className="font-display text-[28px] font-medium tracking-tight text-slate-900 dark:text-white">
            Saved Items
          </h1>
        </div>

        <div className="relative mb-6">
          <Search
            aria-hidden="true"
            className="w-4 h-4 text-slate-400 dark:text-[#787A82] absolute left-4 top-1/2 -translate-y-1/2"
          />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search saved responses..."
            aria-label="Search saved responses"
            className="w-full h-[44px] pl-11 pr-4 rounded-full bg-slate-100 dark:bg-[#26272B] border border-slate-200 dark:border-white/[0.06] text-[15px] text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-[#787A82] focus:outline-none focus:border-[#F25420]/60"
          />
        </div>

        {filtered.length === 0 ? (
          <div className="py-16 text-center space-y-2">
            <Bookmark className="w-8 h-8 mx-auto text-slate-400 dark:text-[#636366]" />
            <p className="text-[15px] text-slate-600 dark:text-[#9CA3AF]">
              No saved responses yet.
            </p>
            <p className="text-[13px] text-slate-400 dark:text-[#636366]">
              Tap the bookmark icon below any AI answer to save it here.
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            {filtered.map((item) => (
              <article
                key={item.id}
                className="rounded-2xl bg-slate-50 dark:bg-[#1A1B1F] border border-slate-200 dark:border-white/[0.07] p-4 space-y-3"
              >
                <div className="flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-[#8E8E93]">
                  <span className="font-medium text-slate-700 dark:text-[#D1D5DB] truncate">
                    {item.conversationTitle}
                  </span>
                  <span className="shrink-0 tabular-nums">
                    {formatRelativeDate(item.savedAt)}
                  </span>
                </div>

                <div className="text-sm">
                  <MarkdownRenderer content={item.content} />
                </div>

                <div className="pt-2 border-t border-slate-200/70 dark:border-white/[0.06] flex items-center justify-between">
                  <button
                    type="button"
                    onClick={() => onOpenConversation(item.conversationId)}
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-[#F25420] hover:text-[#ff7043]"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>Open Chat</span>
                  </button>

                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => handleCopy(item)}
                      aria-label="Copy saved item"
                      className="min-w-[36px] min-h-[36px] inline-flex items-center justify-center rounded-lg text-slate-500 dark:text-[#9CA3AF] hover:bg-slate-200 dark:hover:bg-white/10"
                    >
                      {copiedId === item.id ? (
                        <Check className="w-4 h-4 text-emerald-500" />
                      ) : (
                        <Copy className="w-4 h-4" />
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => onRemoveSaved(item.id)}
                      aria-label={`Remove saved item from ${item.conversationTitle}`}
                      className="min-w-[36px] min-h-[36px] inline-flex items-center justify-center rounded-lg text-slate-500 dark:text-[#9CA3AF] hover:text-red-500 hover:bg-red-500/10"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </article>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
