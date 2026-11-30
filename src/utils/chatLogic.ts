import type {
  AppSettings,
  AttachmentItem,
  Conversation,
  ModelOption,
  ModelTierId,
  SourceItem,
} from '../types';

export const MODEL_OPTIONS: ModelOption[] = [
  {
    id: 'ultra',
    name: 'MS-@i Ultra',
    subtitle: 'Complex reasoning, vision & files',
    backendModel: 'gemini-4-hydrogen',
    supportsVision: true,
    supportsFiles: true,
    thinkingLevel: 'HIGH',
    displayAlias: 'MS-@i Ultra (High Thinking)',
  },
  {
    id: 'fast',
    name: 'MS-@i Fast',
    subtitle: 'Instant everyday responses',
    backendModel: 'gemini-4-hydrogen',
    supportsVision: true,
    supportsFiles: true,
    thinkingLevel: 'LOW',
    displayAlias: 'MS-@i Fast (Low Latency)',
  },
  {
    id: 'mini',
    name: 'MS-@i Mini',
    subtitle: 'Lightweight text model',
    badge: 'Text Only',
    backendModel: 'gemini-3.1-flash-lite',
    supportsVision: false,
    supportsFiles: false,
    thinkingLevel: 'MINIMAL',
    displayAlias: 'MS-@i Mini (Text Only)',
  },
];

export const DEFAULT_SETTINGS: AppSettings = {
  language: 'en',
  theme: 'dark',
  defaultModel: 'ultra',
  webSearchEnabled: true,
  urlCrawlEnabled: true,
  systemInstructions:
    'You are MS-@i, a fast, focused, high-precision AI assistant. Give clear, direct, structured answers. Match the user language automatically (English, Bengali, or any requested language).',
  responseStyle: 'balanced',
  voiceLanguage: 'auto',
  voicePreset: 'Zephyr',
  readAloud: false,
};

export function getModelOption(id: ModelTierId): ModelOption {
  return MODEL_OPTIONS.find((m) => m.id === id) ?? MODEL_OPTIONS[0];
}

export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function validateAttachment(
  file: { name: string; type: string; size: number },
  modelId: ModelTierId,
  existingCount: number
): { ok: true; kind: 'image' | 'file' } | { ok: false; error: string } {
  const model = getModelOption(modelId);
  if (!model.supportsFiles && !model.supportsVision) {
    return {
      ok: false,
      error: `${model.name} is Text Only. Switch to MS-@i Ultra or Fast to attach images or files.`,
    };
  }
  if (existingCount >= 5) {
    return { ok: false, error: 'Maximum 5 attachments allowed per message.' };
  }
  const maxBytes = 10 * 1024 * 1024; // 10 MB
  if (file.size > maxBytes) {
    return { ok: false, error: `File "${file.name}" exceeds the 10 MB limit.` };
  }
  const isImage = file.type.startsWith('image/');
  return { ok: true, kind: isImage ? 'image' : 'file' };
}

export function formatRelativeDate(timestamp: number, now: number = Date.now()): string {
  const diffMs = Math.max(0, now - timestamp);
  const oneDay = 24 * 60 * 60 * 1000;
  const days = Math.floor(diffMs / oneDay);

  if (days === 0) return 'Today';
  if (days === 1) return 'Yesterday';
  if (days < 7) return `${days} days ago`;
  if (days < 14) return 'Last week';
  const weeks = Math.floor(days / 7);
  if (weeks < 5) return `${weeks} weeks ago`;
  return new Date(timestamp).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
  });
}

export function partitionAndFilterConversations(
  conversations: Conversation[],
  query: string
): { pinned: Conversation[]; recent: Conversation[] } {
  const q = query.trim().toLowerCase();
  const filtered = q
    ? conversations.filter((conv) => {
        if (conv.title.toLowerCase().includes(q)) return true;
        return conv.messages.some((m) => m.content.toLowerCase().includes(q));
      })
    : conversations;

  const sorted = [...filtered].sort((a, b) => b.updatedAt - a.updatedAt);
  return {
    pinned: sorted.filter((c) => c.pinned),
    recent: sorted.filter((c) => !c.pinned),
  };
}

export function extractUrls(text: string): string[] {
  const regex = /https?:\/\/[^\s<>"{}|\\^`[\]]+/gi;
  const matches = text.match(regex) ?? [];
  const cleaned = matches.map((u) => u.replace(/[.,;:!?)]+$/, ''));
  return Array.from(new Set(cleaned)).slice(0, 10);
}

export function extractDomain(url: string): string {
  try {
    const parsed = new URL(url);
    return parsed.hostname.replace(/^www\./, '');
  } catch {
    return url;
  }
}

export function deduplicateSources(sources: SourceItem[]): SourceItem[] {
  const seen = new Set<string>();
  const out: SourceItem[] = [];
  for (const s of sources) {
    if (!s.url || !/^https?:\/\//i.test(s.url)) continue;
    const key = s.url.trim();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({
      title: s.title?.trim() || extractDomain(key),
      url: key,
      domain: s.domain?.trim() || extractDomain(key),
    });
  }
  return out;
}

export function deriveConversationTitle(prompt: string, attachments?: AttachmentItem[]): string {
  const clean = prompt.replace(/\s+/g, ' ').trim();
  if (clean.length > 0) {
    return clean.length > 42 ? `${clean.slice(0, 42).trim()}...` : clean;
  }
  if (attachments && attachments.length > 0) {
    return `Analyze ${attachments[0].name}`;
  }
  return 'New Conversation';
}

export function buildSystemInstruction(settings: AppSettings): string {
  const styleMap: Record<AppSettings['responseStyle'], string> = {
    concise: 'Keep responses concise, crisp, and scannable with bullet points where helpful.',
    balanced: 'Provide clear, well-structured, balanced explanations with practical depth.',
    detailed: 'Provide thorough, comprehensive analysis with step-by-step reasoning and examples.',
  };

  const langHint =
    settings.language === 'bn'
      ? 'Prefer Bengali (বাংলা) when the user writes in Bengali or asks a general greeting, and match the user language naturally.'
      : 'Respond in the exact language the user writes in (English, Bengali, etc.).';

  return [settings.systemInstructions.trim(), styleMap[settings.responseStyle], langHint]
    .filter(Boolean)
    .join('\n\n');
}
