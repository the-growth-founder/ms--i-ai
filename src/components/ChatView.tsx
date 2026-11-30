import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowUp,
  Bookmark,
  Check,
  ChevronDown,
  Copy,
  FileText,
  Globe,
  Menu,
  Mic,
  Plus,
  RefreshCw,
  Search,
  Square,
  Volume2,
  X,
} from 'lucide-react';
import type {
  AttachmentItem,
  ChatMessage,
  ModelTierId,
  SourceItem,
} from '../types';
import { formatFileSize, getModelOption } from '../utils/chatLogic';
import { resolveApiUrl } from '../utils/platform';
import { MsLogo } from './MsLogo';
import { MarkdownRenderer } from './MarkdownRenderer';

interface ChatViewProps {
  messages: ChatMessage[];
  modelId: ModelTierId;
  webSearchEnabled: boolean;
  isStreaming: boolean;
  streamingPhase: 'idle' | 'thinking' | 'answering';
  streamingThinkingText: string;
  streamingAnswerText: string;
  streamingSources: SourceItem[];
  attachments: AttachmentItem[];
  savedMessageIds: Set<string>;
  language: 'en' | 'bn';
  voicePreset: string;
  backendServerUrl?: string;
  statusBanner: string | null;
  onDismissBanner: () => void;
  onOpenDrawer: () => void;
  onOpenModelSheet: () => void;
  onOpenPlusSheet: () => void;
  onOpenSources: (sources: SourceItem[]) => void;
  onToggleWebSearch: () => void;
  onRemoveAttachment: (id: string) => void;
  onSendMessage: (prompt: string) => void;
  onStopGeneration: () => void;
  onRegenerateMessage: (assistantMsgId: string) => void;
  onToggleSaveMessage: (msg: ChatMessage) => void;
  onFileInputChange: (files: FileList | null) => void;
  imageInputRef: React.RefObject<HTMLInputElement | null>;
  fileInputRef: React.RefObject<HTMLInputElement | null>;
}

interface SpeechRecognitionEventLike {
  results: {
    length: number;
    [index: number]: {
      0: { transcript: string };
      isFinal?: boolean;
    };
  };
}

interface SpeechRecognitionLike {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

export const ChatView: React.FC<ChatViewProps> = ({
  messages,
  modelId,
  webSearchEnabled,
  isStreaming,
  streamingThinkingText,
  streamingAnswerText,
  streamingSources,
  attachments,
  savedMessageIds,
  language,
  voicePreset,
  backendServerUrl,
  statusBanner,
  onDismissBanner,
  onOpenDrawer,
  onOpenModelSheet,
  onOpenPlusSheet,
  onOpenSources,
  onToggleWebSearch,
  onRemoveAttachment,
  onSendMessage,
  onStopGeneration,
  onRegenerateMessage,
  onToggleSaveMessage,
  onFileInputChange,
  imageInputRef,
  fileInputRef,
}) => {
  const [inputText, setInputText] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [speakingId, setSpeakingId] = useState<string | null>(null);

  // Inline Voice Dictation state (Mockup 9)
  const [isDictating, setIsDictating] = useState(false);
  const [dictationDraft, setDictationDraft] = useState('');
  const [dictationBusy, setDictationBusy] = useState(false);

  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recordedChunksRef = useRef<Blob[]>([]);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const audioPlayerRef = useRef<HTMLAudioElement | null>(null);
  const bottomAnchorRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  const activeModel = getModelOption(modelId);
  const isEmpty = messages.length === 0 && !isStreaming;

  useEffect(() => {
    bottomAnchorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages.length, streamingAnswerText]);

  useEffect(() => {
    return () => {
      cleanupDictation();
      audioPlayerRef.current?.pause();
    };
  }, []);

  const cleanupDictation = () => {
    try {
      recognitionRef.current?.stop();
    } catch {
      // Ignore
    }
    recognitionRef.current = null;
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      try {
        mediaRecorderRef.current.stop();
      } catch {
        // Ignore
      }
    }
    mediaRecorderRef.current = null;
    mediaStreamRef.current?.getTracks().forEach((t) => t.stop());
    mediaStreamRef.current = null;
  };

  const startDictation = async () => {
    setDictationDraft('');
    setIsDictating(true);

    const SpeechRecognitionCtor =
      (window as unknown as Record<string, new () => SpeechRecognitionLike>).SpeechRecognition ||
      (window as unknown as Record<string, new () => SpeechRecognitionLike>).webkitSpeechRecognition;

    if (SpeechRecognitionCtor) {
      try {
        const rec = new SpeechRecognitionCtor();
        rec.continuous = true;
        rec.interimResults = true;
        rec.lang = language === 'bn' ? 'bn-BD' : 'en-US';
        rec.onresult = (event) => {
          let combined = '';
          for (let i = 0; i < event.results.length; i++) {
            combined += event.results[i][0].transcript;
          }
          if (combined.trim()) {
            setDictationDraft(combined.trim());
          }
        };
        rec.onerror = () => {
          // Keep dictation bar open matching Mockup 9
        };
        recognitionRef.current = rec;
        rec.start();
        return;
      } catch {
        // Fall through to MediaRecorder
      }
    }

    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        return;
      }
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaStreamRef.current = stream;
      recordedChunksRef.current = [];
      const recorder = new MediaRecorder(stream);
      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) recordedChunksRef.current.push(e.data);
      };
      recorder.start();
      mediaRecorderRef.current = recorder;
    } catch {
      // Keep clean Mockup 9 Listening state open so user can inspect or press Done
    }
  };

  const cancelDictation = () => {
    cleanupDictation();
    setIsDictating(false);
    setDictationDraft('');
  };

  const finishDictation = async () => {
    const recorder = mediaRecorderRef.current;
    if (recorder && recorder.state !== 'inactive') {
      setDictationBusy(true);
      await new Promise<void>((resolve) => {
        recorder.onstop = () => resolve();
        recorder.stop();
      });
      mediaStreamRef.current?.getTracks().forEach((t) => t.stop());
      mediaStreamRef.current = null;
      mediaRecorderRef.current = null;

      try {
        const blob = new Blob(recordedChunksRef.current, { type: recorder.mimeType || 'audio/webm' });
        const base64 = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onloadend = () => {
            const result = String(reader.result || '');
            resolve(result.includes(',') ? result.split(',')[1] : result);
          };
          reader.onerror = () => reject(new Error('Failed to read audio'));
          reader.readAsDataURL(blob);
        });

        const resp = await fetch(resolveApiUrl('/api/transcribe', backendServerUrl), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            audioBase64: base64,
            mimeType: blob.type || 'audio/webm',
          }),
        });
        const data = (await resp.json()) as { transcript?: string };
        if (data.transcript) {
          setInputText((prev) => (prev ? `${prev} ${data.transcript}` : data.transcript!));
        }
      } catch {
        // Fallback to draft
        if (dictationDraft.trim()) {
          setInputText(dictationDraft.trim());
        }
      } finally {
        setDictationBusy(false);
        setIsDictating(false);
        setDictationDraft('');
      }
      return;
    }

    const fallbackText = dictationDraft.trim();
    cleanupDictation();
    setIsDictating(false);
    if (fallbackText) {
      setInputText((prev) => (prev ? `${prev} ${fallbackText}` : fallbackText));
    }
    setDictationDraft('');
  };

  const handleSubmit = (e?: React.FormEvent) => {
    e?.preventDefault();
    if (isStreaming) return;
    const textToSend = isDictating ? dictationDraft.trim() || inputText.trim() : inputText.trim();
    if (!textToSend && attachments.length === 0) return;

    if (isDictating) {
      cleanupDictation();
      setIsDictating(false);
      setDictationDraft('');
    }
    setInputText('');
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
    }
    onSendMessage(textToSend);
  };

  const handleCopyMessage = (msg: ChatMessage) => {
    navigator.clipboard?.writeText(msg.content).catch(() => {});
    setCopiedId(msg.id);
    setTimeout(() => setCopiedId(null), 1600);
  };

  const handleReadAloud = async (msg: ChatMessage) => {
    if (speakingId === msg.id) {
      audioPlayerRef.current?.pause();
      window.speechSynthesis?.cancel();
      setSpeakingId(null);
      return;
    }
    audioPlayerRef.current?.pause();
    window.speechSynthesis?.cancel();
    setSpeakingId(msg.id);
    try {
      const resp = await fetch(resolveApiUrl('/api/tts', backendServerUrl), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: msg.content, voiceName: voicePreset }),
      });
      const data = (await resp.json()) as { audioBase64?: string; mimeType?: string };
      if (resp.ok && data.audioBase64) {
        const audio = new Audio(`data:${data.mimeType || 'audio/wav'};base64,${data.audioBase64}`);
        audioPlayerRef.current = audio;
        audio.onended = () => setSpeakingId(null);
        audio.onerror = () => setSpeakingId(null);
        await audio.play();
        return;
      }
      // Browser SpeechSynthesis fallback
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        const utter = new SpeechSynthesisUtterance(msg.content);
        utter.onend = () => setSpeakingId(null);
        utter.onerror = () => setSpeakingId(null);
        window.speechSynthesis.speak(utter);
      } else {
        setSpeakingId(null);
      }
    } catch {
      setSpeakingId(null);
    }
  };

  const canSend =
    !isStreaming &&
    (inputText.trim().length > 0 ||
      dictationDraft.trim().length > 0 ||
      attachments.length > 0);

  return (
    <div className="flex flex-col h-full bg-white dark:bg-[#0F0F10] text-slate-900 dark:text-[#F3F4F6]">
      {/* Hidden native file inputs */}
      <input
        ref={imageInputRef}
        type="file"
        accept="image/*"
        multiple
        className="hidden"
        aria-label="Upload image file"
        onChange={(e) => {
          onFileInputChange(e.target.files);
          e.target.value = '';
        }}
      />
      <input
        ref={fileInputRef}
        type="file"
        accept=".pdf,.txt,.md,.csv,.json,.xml,.html,.js,.ts,.py"
        multiple
        className="hidden"
        aria-label="Upload document file"
        onChange={(e) => {
          onFileInputChange(e.target.files);
          e.target.value = '';
        }}
      />

      {/* Top Bar matching Mockups 1, 3, 5, 6, 9, 13, 14, 15 */}
      <header className="shrink-0 h-[60px] px-5 flex items-center justify-between gap-4">
        <button
          type="button"
          onClick={onOpenDrawer}
          aria-label="Toggle navigation menu"
          className="min-w-[40px] min-h-[40px] -ml-2 inline-flex items-center justify-center rounded-xl text-slate-600 dark:text-[#9CA3AF] hover:text-slate-900 dark:hover:text-white transition-colors"
        >
          <Menu className="w-5 h-5 stroke-[1.7]" />
        </button>

        <div className="flex items-center justify-center">
          <MsLogo variant="symbol" size={26} />
        </div>

        <button
          type="button"
          onClick={onOpenModelSheet}
          aria-label={`Select AI Model, current ${activeModel.name}`}
          className="min-h-[34px] px-3.5 py-1 rounded-full bg-slate-100 dark:bg-[#232429] hover:bg-slate-200 dark:hover:bg-[#2D2E35] border border-slate-200 dark:border-white/[0.08] inline-flex items-center gap-1.5 text-[13.5px] text-slate-700 dark:text-[#A1A1AA] transition-colors whitespace-nowrap shrink-0"
        >
          <span>{modelId === 'ultra' ? 'Model' : activeModel.name.replace('MS-@i ', '')}</span>
          <ChevronDown className="w-3.5 h-3.5 opacity-80" />
        </button>
      </header>

      {/* Optional inline status banner */}
      {statusBanner && (
        <div className="w-full px-4 pt-1">
          <div className="flex items-center justify-between gap-2 px-3.5 py-2 rounded-xl bg-[#F25420]/10 border border-[#F25420]/25 text-[12.5px] text-[#C84314] dark:text-[#F7B89C]">
            <span>{statusBanner}</span>
            <button
              type="button"
              onClick={onDismissBanner}
              aria-label="Dismiss notification"
              className="p-0.5 rounded-md hover:bg-[#F25420]/15"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Main Message Scroll Region */}
      <main className="flex-1 overflow-y-auto px-5">
        <div className="w-full min-h-full flex flex-col">
          {isEmpty ? (
            /* Exact Welcome Empty State matching Mockup 13 & 9 */
            <div className="flex-1 flex flex-col items-center justify-center text-center px-3 py-10">
              <h1 className="font-display text-[26px] font-medium tracking-tight text-slate-900 dark:text-[#F3F4F6]">
                {language === 'bn' ? 'MS-@i এ স্বাগতম' : 'Welcome to MS-@i'}
              </h1>
              <p className="mt-2.5 text-[15px] leading-relaxed text-slate-500 dark:text-[#787A82] max-w-[260px]">
                {language === 'bn'
                  ? 'স্মার্ট সার্চ ও ভয়েসসহ দ্রুত, ফোকাসড AI চ্যাট।'
                  : 'Fast, focused AI chat with smart search & voice.'}
              </p>
            </div>
          ) : (
            <div className="py-4 space-y-5 flex-1">
              {messages.map((msg) => {
                if (msg.role === 'user') {
                  return (
                    <div key={msg.id} className="flex justify-end">
                      <div className="max-w-[84%] rounded-[20px] rounded-br-[5px] bg-slate-100 dark:bg-[#2F3037] text-slate-900 dark:text-[#F3F4F6] px-4 py-3 border border-slate-200/70 dark:border-white/[0.04]">
                        {msg.attachments && msg.attachments.length > 0 ? (
                          <div className="flex items-center gap-3">
                            <div className="flex flex-wrap gap-2 shrink-0">
                              {msg.attachments.map((att) =>
                                att.kind === 'image' && att.previewUrl ? (
                                  <img
                                    key={att.id}
                                    src={att.previewUrl}
                                    alt={att.name}
                                    referrerPolicy="no-referrer"
                                    className="w-12 h-12 rounded-xl object-cover border border-white/10"
                                  />
                                ) : (
                                  <div
                                    key={att.id}
                                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-slate-200 dark:bg-[#1E1F23] text-xs text-slate-700 dark:text-[#D1D5DB]"
                                  >
                                    <FileText className="w-3.5 h-3.5 text-[#F25420]" />
                                    <span className="max-w-[110px] truncate">{att.name}</span>
                                  </div>
                                )
                              )}
                            </div>
                            {msg.content && (
                              <p className="text-[15px] leading-[1.4] whitespace-pre-wrap">
                                {msg.content}
                              </p>
                            )}
                          </div>
                        ) : (
                          <p className="text-[15px] leading-[1.45] whitespace-pre-wrap">
                            {msg.content}
                          </p>
                        )}
                      </div>
                    </div>
                  );
                }

                // Assistant message matching Mockups 5, 14, 15
                const isSaved = savedMessageIds.has(msg.id);
                const sourceCount = msg.sources?.length ?? msg.searchedSourcesCount ?? 0;

                return (
                  <div key={msg.id} className="space-y-3">
                    {/* Optional Searched N sources badge + auto-search toggle (Mockup 5) */}
                    {sourceCount > 0 && (
                      <div className="flex items-center gap-3">
                        <button
                          type="button"
                          onClick={() => onOpenSources(msg.sources ?? [])}
                          className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-[#F25420]/15 hover:bg-[#F25420]/25 border border-[#F25420]/25 text-[13px] text-[#C84314] dark:text-[#E58354] transition-colors"
                        >
                          <Search className="w-3.5 h-3.5" />
                          <span>
                            Searched {sourceCount} {sourceCount === 1 ? 'source' : 'sources'}
                          </span>
                        </button>
                        <button
                          type="button"
                          role="switch"
                          aria-checked={webSearchEnabled}
                          aria-label="Toggle automatic web search"
                          onClick={onToggleWebSearch}
                          className={`relative w-8 h-4 rounded-full transition-colors ${
                            webSearchEnabled
                              ? 'bg-[#F25420]/30'
                              : 'bg-slate-300 dark:bg-white/15'
                          }`}
                        >
                          <span
                            className={`absolute top-0.5 w-3 h-3 rounded-full transition-transform ${
                              webSearchEnabled
                                ? 'left-4 bg-[#F25420]'
                                : 'left-0.5 bg-slate-500 dark:bg-[#8E8E93]'
                            }`}
                          />
                        </button>
                      </div>
                    )}

                    {/* Response body */}
                    <MarkdownRenderer content={msg.content} />

                    {/* Message Action Bar matching Mockup 15: Copy, Regenerate, Bookmark, Sources, Read Aloud */}
                    <div className="flex items-center gap-1 pt-0.5">
                      <button
                        type="button"
                        onClick={() => handleCopyMessage(msg)}
                        aria-label="Copy response"
                        title="Copy"
                        className="min-w-[34px] min-h-[34px] inline-flex items-center justify-center rounded-lg text-slate-500 dark:text-[#8E8E93] hover:text-slate-900 dark:hover:text-white transition-colors"
                      >
                        {copiedId === msg.id ? (
                          <Check className="w-[17px] h-[17px] text-emerald-500" />
                        ) : (
                          <Copy className="w-[17px] h-[17px] stroke-[1.6]" />
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() => onRegenerateMessage(msg.id)}
                        aria-label="Regenerate response"
                        title="Regenerate"
                        className="min-w-[34px] min-h-[34px] inline-flex items-center justify-center rounded-lg text-slate-500 dark:text-[#8E8E93] hover:text-slate-900 dark:hover:text-white transition-colors"
                      >
                        <RefreshCw className="w-[17px] h-[17px] stroke-[1.6]" />
                      </button>

                      <button
                        type="button"
                        onClick={() => onToggleSaveMessage(msg)}
                        aria-label={isSaved ? 'Remove from saved items' : 'Save response'}
                        aria-pressed={isSaved}
                        title={isSaved ? 'Saved' : 'Save'}
                        className={`min-w-[34px] min-h-[34px] inline-flex items-center justify-center rounded-lg transition-colors ${
                          isSaved
                            ? 'text-[#F25420]'
                            : 'text-slate-500 dark:text-[#8E8E93] hover:text-slate-900 dark:hover:text-white'
                        }`}
                      >
                        <Bookmark
                          className={`w-[17px] h-[17px] stroke-[1.6] ${
                            isSaved ? 'fill-current' : ''
                          }`}
                        />
                      </button>

                      <button
                        type="button"
                        onClick={() => onOpenSources(msg.sources ?? [])}
                        aria-label="View sources"
                        title="Sources"
                        className="min-w-[34px] min-h-[34px] inline-flex items-center justify-center rounded-lg text-slate-500 dark:text-[#8E8E93] hover:text-slate-900 dark:hover:text-white transition-colors"
                      >
                        <Globe className="w-[17px] h-[17px] stroke-[1.6]" />
                      </button>

                      <button
                        type="button"
                        onClick={() => handleReadAloud(msg)}
                        aria-label={speakingId === msg.id ? 'Stop reading aloud' : 'Read response aloud'}
                        title="Read Aloud"
                        className={`min-w-[34px] min-h-[34px] inline-flex items-center justify-center rounded-lg transition-colors ${
                          speakingId === msg.id
                            ? 'text-[#F25420]'
                            : 'text-slate-500 dark:text-[#8E8E93] hover:text-slate-900 dark:hover:text-white'
                        }`}
                      >
                        <Volume2 className="w-[17px] h-[17px] stroke-[1.6]" />
                      </button>
                    </div>
                  </div>
                );
              })}

              {/* Live Streaming & Thinking State matching Mockup 14 */}
              {isStreaming && (
                <div className="space-y-3" aria-live="polite">
                  <div className="flex items-center gap-2 text-[15px] text-slate-500 dark:text-[#787A82]">
                    <span>Thinking...</span>
                    <span
                      aria-hidden="true"
                      className="w-2 h-2 rounded-full bg-[#F25420] ms-thinking-dot"
                    />
                  </div>

                  {streamingSources.length > 0 && (
                    <button
                      type="button"
                      onClick={() => onOpenSources(streamingSources)}
                      className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-[#F25420]/15 border border-[#F25420]/25 text-[13px] text-[#E58354]"
                    >
                      <Search className="w-3.5 h-3.5" />
                      <span>Searched {streamingSources.length} sources</span>
                    </button>
                  )}

                  {streamingThinkingText && !streamingAnswerText && (
                    <p className="text-[13.5px] leading-relaxed text-slate-500 dark:text-[#7E8088] line-clamp-2">
                      {streamingThinkingText}
                    </p>
                  )}

                  {streamingAnswerText && (
                    <MarkdownRenderer content={streamingAnswerText} isStreaming />
                  )}
                </div>
              )}

              <div ref={bottomAnchorRef} className="h-2" />
            </div>
          )}
        </div>
      </main>

      {/* Bottom Composer matching Mockups 1, 9, 13, 14, 15 */}
      <div className="shrink-0 px-4 pb-5 pt-2">
        <div className="w-full">
          <form
            onSubmit={handleSubmit}
            className="rounded-[24px] bg-slate-100 dark:bg-[#2A2B31] border border-slate-200 dark:border-white/[0.07] overflow-hidden shadow-lg shadow-black/20"
          >
            {/* 1. Inline Voice Dictation Listening Header (Mockup 9) */}
            {isDictating && (
              <div className="px-4 py-2.5 bg-gradient-to-r from-[#6D331B] to-[#532615] flex items-center justify-between gap-3 text-[14px]">
                <div className="flex items-center gap-2.5 text-white">
                  <span className="w-2.5 h-2.5 rounded-full bg-[#F25420] ms-thinking-dot" />
                  <span className="font-normal">
                    {dictationBusy ? 'Transcribing...' : 'Listening...'}
                  </span>
                </div>
                <div className="flex items-center gap-4">
                  <button
                    type="button"
                    onClick={cancelDictation}
                    className="text-white/65 hover:text-white transition-colors font-normal"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={finishDictation}
                    disabled={dictationBusy}
                    className="text-[#FF7D45] hover:text-[#FFA27A] font-medium transition-colors"
                  >
                    Done
                  </button>
                </div>
              </div>
            )}

            {/* 2. Attachment Preview Tray (Mockup 1) */}
            {attachments.length > 0 && (
              <div className="px-3.5 pt-3.5 pb-3 flex items-center gap-2.5 overflow-x-auto border-b border-slate-200/80 dark:border-white/[0.08]">
                {attachments.map((att) =>
                  att.kind === 'image' && att.previewUrl ? (
                    <div
                      key={att.id}
                      className="relative w-[56px] h-[56px] rounded-xl overflow-hidden border border-slate-300 dark:border-white/15 shrink-0"
                    >
                      <img
                        src={att.previewUrl}
                        alt={att.name}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                      <button
                        type="button"
                        onClick={() => onRemoveAttachment(att.id)}
                        aria-label={`Remove ${att.name}`}
                        className="absolute top-1 right-1 w-4 h-4 rounded-full bg-black/75 text-white flex items-center justify-center hover:bg-black"
                      >
                        <X className="w-2.5 h-2.5" />
                      </button>
                    </div>
                  ) : (
                    <div
                      key={att.id}
                      className="relative flex-1 min-w-[185px] flex items-center gap-2.5 pl-3 pr-7 py-2 rounded-xl bg-white dark:bg-[#191A1E] border border-slate-200 dark:border-white/[0.08] shrink-0"
                    >
                      <FileText className="w-4 h-4 text-slate-500 dark:text-[#9CA3AF] shrink-0" />
                      <div className="min-w-0">
                        <div className="flex items-center gap-1 text-[13px] text-slate-900 dark:text-white">
                          <span className="truncate font-normal">
                            {att.name}
                          </span>
                          <span className="text-slate-400 dark:text-[#8E8E93] tabular-nums whitespace-nowrap">
                            • {formatFileSize(att.sizeBytes)}
                          </span>
                        </div>
                        <div className="flex items-center gap-1.5 mt-0.5 text-[11.5px] text-slate-500 dark:text-[#8E8E93]">
                          <span className="w-2 h-2 rounded-full bg-[#34C759]" />
                          <span>Ready</span>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => onRemoveAttachment(att.id)}
                        aria-label={`Remove ${att.name}`}
                        className="absolute top-1.5 right-1.5 w-4 h-4 rounded-full bg-slate-200 dark:bg-white/15 text-slate-600 dark:text-[#D1D5DB] flex items-center justify-center hover:bg-slate-300 dark:hover:bg-white/25"
                      >
                        <X className="w-2.5 h-2.5" />
                      </button>
                    </div>
                  )
                )}
              </div>
            )}

            {/* 3. Prompt Text Input */}
            <div className="px-4 pt-3 pb-1">
              <textarea
                ref={textareaRef}
                rows={1}
                value={isDictating ? (dictationDraft ? `"${dictationDraft}"` : '') : inputText}
                onChange={(e) => {
                  const val = e.target.value;
                  if (isDictating) {
                    setDictationDraft(val.replace(/^"|"$/g, ''));
                  } else {
                    setInputText(val);
                  }
                  e.target.style.height = 'auto';
                  e.target.style.height = `${Math.min(e.target.scrollHeight, 120)}px`;
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    handleSubmit();
                  }
                }}
                placeholder={
                  isDictating
                    ? 'Speak now...'
                    : language === 'bn'
                    ? 'যেকোনো কিছু জিজ্ঞাসা করুন...'
                    : 'Ask anything...'
                }
                aria-label="Ask anything"
                className="w-full resize-none bg-transparent text-[15.5px] leading-relaxed text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-[#7E8088] focus:outline-none max-h-[120px]"
              />
            </div>

            {/* 4. Bottom Action Row: + left, Mic & Orange Send (or Stop) right */}
            <div className="px-3 pb-2.5 pt-0.5 flex items-center justify-between">
              <button
                type="button"
                onClick={onOpenPlusSheet}
                aria-label="Add image, file, or live voice"
                className="w-9 h-9 rounded-full inline-flex items-center justify-center text-slate-500 dark:text-[#8E8E93] hover:text-slate-900 dark:hover:text-white transition-colors"
              >
                <Plus className="w-5 h-5 stroke-[1.6]" />
              </button>

              <div className="flex items-center gap-2">
                {!isStreaming && (
                  <button
                    type="button"
                    onClick={isDictating ? finishDictation : startDictation}
                    aria-label={isDictating ? 'Finish voice input' : 'Start voice dictation'}
                    className={`w-9 h-9 rounded-full inline-flex items-center justify-center transition-colors ${
                      isDictating
                        ? 'bg-[#F25420]/20 text-[#F25420]'
                        : 'text-slate-500 dark:text-[#9CA3AF] hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    <Mic className="w-[18px] h-[18px] stroke-[1.7]" />
                  </button>
                )}

                {isStreaming ? (
                  <button
                    type="button"
                    onClick={onStopGeneration}
                    aria-label="Stop Generation"
                    className="w-9 h-9 rounded-full bg-slate-300 dark:bg-[#52535A] hover:bg-slate-400 dark:hover:bg-[#64656D] text-slate-900 dark:text-white inline-flex items-center justify-center transition-colors"
                  >
                    <Square className="w-3.5 h-3.5 fill-current" />
                  </button>
                ) : (
                  <button
                    type="submit"
                    disabled={!canSend}
                    aria-label="Send message"
                    className={`w-9 h-9 rounded-full inline-flex items-center justify-center transition-all ${
                      canSend
                        ? 'bg-[#E9531E] hover:bg-[#F25420] text-white shadow-md shadow-[#E9531E]/25 active:scale-95'
                        : 'bg-[#E9531E] text-white/95 cursor-default'
                    }`}
                  >
                    <ArrowUp className="w-[18px] h-[18px] stroke-[2.2]" />
                  </button>
                )}
              </div>
            </div>
          </form>

          {/* Stop Generation label matching Mockup 14 */}
          {isStreaming && (
            <div className="flex justify-end pr-2 pt-1.5">
              <button
                type="button"
                onClick={onStopGeneration}
                className="text-[12px] text-slate-500 dark:text-[#787A82] hover:text-slate-900 dark:hover:text-white transition-colors"
              >
                Stop Generation
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
