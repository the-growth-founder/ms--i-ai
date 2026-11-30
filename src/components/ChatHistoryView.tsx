import React, { useState } from 'react';
import {
  ArrowLeft,
  MoreHorizontal,
  Pencil,
  Pin,
  PinOff,
  Search,
  Trash2,
} from 'lucide-react';
import type { Conversation } from '../types';
import {
  formatRelativeDate,
  partitionAndFilterConversations,
} from '../utils/chatLogic';
import { MsLogo } from './MsLogo';

interface ChatHistoryViewProps {
  conversations: Conversation[];
  activeConversationId: string | null;
  onBack: () => void;
  onSelectConversation: (id: string) => void;
  onTogglePin: (id: string) => void;
  onRenameConversation: (id: string, title: string) => void;
  onDeleteConversation: (id: string) => void;
}

/**
 * Exact Chat History screen matching Mockup 10:
 * - Top-left ms• logo, below it ← back arrow, below it "Chat History" title
 * - Rounded pill search bar "Search conversations..."
 * - PINNED section: Full-width highlighted row (#1E1F23) with orange left accent bar,
 *   orange tilted pushpin icon 📌, "Project Brainstorm", orange dot ●, and ••• menu
 * - RECENT section: Clean rows with title on left, relative date + ••• on right
 */
export const ChatHistoryView: React.FC<ChatHistoryViewProps> = ({
  conversations,
  activeConversationId,
  onBack,
  onSelectConversation,
  onTogglePin,
  onRenameConversation,
  onDeleteConversation,
}) => {
  const [query, setQuery] = useState('');
  const [menuOpenId, setMenuOpenId] = useState<string | null>(null);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');

  const { pinned, recent } = partitionAndFilterConversations(conversations, query);

  const startRename = (conv: Conversation) => {
    setMenuOpenId(null);
    setRenamingId(conv.id);
    setRenameDraft(conv.title);
  };

  const commitRename = (id: string) => {
    const trimmed = renameDraft.trim();
    if (trimmed) {
      onRenameConversation(id, trimmed);
    }
    setRenamingId(null);
    setRenameDraft('');
  };

  const renderRow = (conv: Conversation, isPinnedSection: boolean) => {
    const isMenuOpen = menuOpenId === conv.id;
    const isRenaming = renamingId === conv.id;
    const isCurrent = conv.id === activeConversationId;

    return (
      <div
        key={conv.id}
        className={`relative group flex items-center justify-between gap-3 transition-colors ${
          isPinnedSection
            ? 'bg-slate-100/90 dark:bg-[#1E1F24] px-5 py-3.5'
            : 'px-5 py-3.5 border-b border-slate-200/70 dark:border-white/[0.06] hover:bg-slate-100/60 dark:hover:bg-white/[0.03]'
        } ${isCurrent && !isPinnedSection ? 'bg-slate-100/70 dark:bg-white/[0.04]' : ''}`}
      >
        {/* Signature orange vertical accent bar on pinned row matching Mockup 10 */}
        {isPinnedSection && (
          <span
            aria-hidden="true"
            className="absolute left-0 top-1/2 -translate-y-1/2 w-[3.5px] h-6 rounded-r-full bg-[#F25420]"
          />
        )}

        {isRenaming ? (
          <form
            className="flex-1 flex items-center gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              commitRename(conv.id);
            }}
          >
            <input
              type="text"
              value={renameDraft}
              onChange={(e) => setRenameDraft(e.target.value)}
              autoFocus
              aria-label="Rename conversation"
              className="flex-1 px-3 py-1.5 rounded-lg bg-white dark:bg-[#2A2B30] border border-[#F25420] text-sm text-slate-900 dark:text-white focus:outline-none"
            />
            <button
              type="submit"
              className="px-3 py-1.5 rounded-lg bg-[#F25420] text-white text-xs font-medium"
            >
              Save
            </button>
            <button
              type="button"
              onClick={() => setRenamingId(null)}
              className="px-2.5 py-1.5 rounded-lg text-xs text-slate-500 dark:text-[#9CA3AF]"
            >
              Cancel
            </button>
          </form>
        ) : (
          <button
            type="button"
            onClick={() => onSelectConversation(conv.id)}
            className="flex-1 min-w-0 flex items-center gap-2.5 text-left"
          >
            {isPinnedSection && (
              <Pin className="w-4 h-4 text-[#F25420] fill-[#F25420] shrink-0" />
            )}
            <span className="text-[16px] text-slate-900 dark:text-[#F3F4F6] truncate">
              {conv.title}
            </span>
          </button>
        )}

        {!isRenaming && (
          <div className="flex items-center gap-2.5 shrink-0">
            {isPinnedSection ? (
              <span
                aria-label="Pinned conversation indicator"
                className="w-2 h-2 rounded-full bg-[#F25420] -mt-1.5"
              />
            ) : (
              <span className="text-[13px] text-slate-400 dark:text-[#787A82] tabular-nums whitespace-nowrap">
                {formatRelativeDate(conv.updatedAt)}
              </span>
            )}

            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setMenuOpenId(isMenuOpen ? null : conv.id);
              }}
              aria-label={`Options for ${conv.title}`}
              aria-expanded={isMenuOpen}
              className="min-w-[32px] min-h-[32px] inline-flex items-center justify-center rounded-lg text-slate-500 dark:text-[#8E8E93] hover:text-slate-900 dark:hover:text-white transition-colors"
            >
              <MoreHorizontal className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Context Action Menu */}
        {isMenuOpen && (
          <div
            role="menu"
            className="absolute right-4 top-12 z-20 w-40 rounded-xl bg-white dark:bg-[#26272C] border border-slate-200 dark:border-white/10 shadow-xl py-1.5 text-sm"
          >
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                onTogglePin(conv.id);
                setMenuOpenId(null);
              }}
              className="w-full px-3.5 py-2 flex items-center gap-2.5 text-left text-slate-700 dark:text-[#E5E7EB] hover:bg-slate-100 dark:hover:bg-white/[0.07]"
            >
              {conv.pinned ? <PinOff className="w-4 h-4" /> : <Pin className="w-4 h-4" />}
              <span>{conv.pinned ? 'Unpin' : 'Pin'}</span>
            </button>
            <button
              type="button"
              role="menuitem"
              onClick={() => startRename(conv)}
              className="w-full px-3.5 py-2 flex items-center gap-2.5 text-left text-slate-700 dark:text-[#E5E7EB] hover:bg-slate-100 dark:hover:bg-white/[0.07]"
            >
              <Pencil className="w-4 h-4" />
              <span>Rename</span>
            </button>
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                onDeleteConversation(conv.id);
                setMenuOpenId(null);
              }}
              className="w-full px-3.5 py-2 flex items-center gap-2.5 text-left text-red-600 dark:text-red-400 hover:bg-red-500/10"
            >
              <Trash2 className="w-4 h-4" />
              <span>Delete</span>
            </button>
          </div>
        )}
      </div>
    );
  };

  return (
    <div
      className="flex flex-col h-full bg-white dark:bg-[#0F0F10] text-slate-900 dark:text-[#F3F4F6] overflow-y-auto"
      onClick={() => {
        if (menuOpenId) setMenuOpenId(null);
      }}
    >
      <div className="mx-auto w-full px-5 pt-5 pb-8">
        {/* Top Brand + Back Arrow + Title matching Mockup 10 */}
        <div className="space-y-2.5 mb-4">
          <MsLogo variant="symbol" size={25} />
          <div>
            <button
              type="button"
              onClick={onBack}
              aria-label="Back to chat"
              className="min-w-[36px] min-h-[36px] -ml-1.5 inline-flex items-center justify-center rounded-xl text-slate-500 dark:text-[#9CA3AF] hover:text-slate-900 dark:hover:text-white transition-colors"
            >
              <ArrowLeft className="w-5 h-5 stroke-[1.6]" />
            </button>
          </div>
          <h1 className="font-display text-[26px] font-medium tracking-tight text-slate-900 dark:text-white">
            Chat History
          </h1>
        </div>

        {/* Search Input matching Mockup 10 */}
        <div className="relative mb-5">
          <Search
            aria-hidden="true"
            className="w-4 h-4 text-slate-400 dark:text-[#787A82] absolute left-4 top-1/2 -translate-y-1/2"
          />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search conversations..."
            aria-label="Search conversations"
            className="w-full h-[42px] pl-11 pr-4 rounded-full bg-slate-100 dark:bg-[#27282E] border border-slate-200 dark:border-white/[0.06] text-[14.5px] text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-[#787A82] focus:outline-none focus:border-[#F25420]/60"
          />
        </div>

        {/* PINNED Section */}
        {pinned.length > 0 && (
          <section className="mb-5">
            <h2 className="text-[11.5px] font-medium tracking-[0.06em] text-slate-500 dark:text-[#787A82] mb-2">
              PINNED
            </h2>
            <div className="-mx-5 space-y-1">
              {pinned.map((c) => renderRow(c, true))}
            </div>
          </section>
        )}

        {/* RECENT Section */}
        <section>
          <h2 className="text-[11.5px] font-medium tracking-[0.06em] text-slate-500 dark:text-[#787A82] mb-1">
            RECENT
          </h2>
          {recent.length === 0 && pinned.length === 0 ? (
            <div className="py-10 text-center text-sm text-slate-500 dark:text-[#787A82]">
              {query.trim()
                ? 'No conversations match your search.'
                : 'No conversations yet. Start a new chat!'}
            </div>
          ) : recent.length === 0 ? (
            <div className="py-6 text-sm text-slate-500 dark:text-[#787A82]">
              No recent unpinned conversations.
            </div>
          ) : (
            <div className="-mx-5">
              {recent.map((c) => renderRow(c, false))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
