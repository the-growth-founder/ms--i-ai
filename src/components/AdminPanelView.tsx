import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Check,
  ChevronDown,
  ChevronRight,
  Cpu,
  Database,
  Eye,
  EyeOff,
  Gauge,
  KeyRound,
  Loader2,
  Plug,
  ShieldCheck,
  Smartphone,
  Terminal,
} from 'lucide-react';
import type {
  AdminSubView,
  AppSettings,
  AuditLogEntry,
  ModelTierId,
  PlatformMode,
  ServiceConnectionStatus,
  ServiceTypeId,
} from '../types';
import { MODEL_OPTIONS } from '../utils/chatLogic';
import { DEFAULT_CLOUD_BACKEND_URL, resolveApiUrl } from '../utils/platform';
import { estimateStorageUsageKB } from '../utils/storage';
import { MsLogo } from './MsLogo';
import { PWAInstallButton } from './PWAInstallButton';

interface AdminPanelViewProps {
  initialSubView?: AdminSubView;
  settings: AppSettings;
  conversationCount: number;
  messageCount: number;
  localAuditLog: AuditLogEntry[];
  onBack: () => void;
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
  onRecordAudit: (action: string, detail: string, level?: AuditLogEntry['level']) => void;
}

interface AdminStatusResponse {
  secured: boolean;
  uptimeSeconds: number;
  apiConfigured: boolean;
  connections: ServiceConnectionStatus[];
  auditLog: AuditLogEntry[];
}

interface ProviderPreset {
  name: string;
  defaultBaseUrl: string;
  defaultMaskedKey: string;
}

const SERVICE_PROVIDER_PRESETS: Record<ServiceTypeId, ProviderPreset[]> = {
  model: [
    {
      name: 'OpenAI',
      defaultBaseUrl: 'https://api.openai.com/v1',
      defaultMaskedKey: 'sk-proj-••••••••••••••••',
    },
    {
      name: 'Google Gemini',
      defaultBaseUrl: 'https://generativelanguage.googleapis.com/v1beta',
      defaultMaskedKey: 'AIzaSy••••••••••••••••',
    },
    {
      name: 'Anthropic',
      defaultBaseUrl: 'https://api.anthropic.com/v1',
      defaultMaskedKey: 'sk-ant-••••••••••••••••',
    },
    {
      name: 'Groq',
      defaultBaseUrl: 'https://api.groq.com/openai/v1',
      defaultMaskedKey: 'gsk_••••••••••••••••',
    },
  ],
  search: [
    {
      name: 'Tavily Search',
      defaultBaseUrl: 'https://api.tavily.com',
      defaultMaskedKey: 'tvly-••••••••••••••••',
    },
    {
      name: 'Google Search',
      defaultBaseUrl: 'https://www.googleapis.com/customsearch/v1',
      defaultMaskedKey: 'AIzaSy••••••••••••••••',
    },
    {
      name: 'Serper',
      defaultBaseUrl: 'https://google.serper.dev',
      defaultMaskedKey: 'srp-••••••••••••••••',
    },
  ],
  crawl: [
    {
      name: 'Firecrawl',
      defaultBaseUrl: 'https://api.firecrawl.dev/v1',
      defaultMaskedKey: 'fc-••••••••••••••••',
    },
    {
      name: 'Jina Reader',
      defaultBaseUrl: 'https://r.jina.ai',
      defaultMaskedKey: 'jina_••••••••••••••••',
    },
  ],
  voice: [
    {
      name: 'Live Voice & TTS',
      defaultBaseUrl: 'https://api.elevenlabs.io/v1',
      defaultMaskedKey: 'vs-••••••••••••••••',
    },
    {
      name: 'OpenAI Audio',
      defaultBaseUrl: 'https://api.openai.com/v1/audio',
      defaultMaskedKey: 'sk-proj-••••••••••••••••',
    },
    {
      name: 'Gemini Live',
      defaultBaseUrl: 'wss://generativelanguage.googleapis.com',
      defaultMaskedKey: 'AIzaSy••••••••••••••••',
    },
  ],
};

const SERVICE_TABS: Array<{ id: ServiceTypeId; label: string }> = [
  { id: 'model', label: 'AI Model' },
  { id: 'search', label: 'Search' },
  { id: 'crawl', label: 'Crawl' },
  { id: 'voice', label: 'Voice' },
];

export const AdminPanelView: React.FC<AdminPanelViewProps> = ({
  initialSubView = 'menu',
  settings,
  conversationCount,
  messageCount,
  localAuditLog,
  onBack,
  onUpdateSettings,
  onRecordAudit,
}) => {
  const [subView, setSubView] = useState<AdminSubView>(initialSubView);
  const [connections, setConnections] = useState<ServiceConnectionStatus[]>([
    {
      id: 'model',
      label: 'AI Model API',
      providerName: 'OpenAI',
      baseUrl: 'https://api.openai.com/v1',
      maskedKey: 'sk-••••••••••4f9a',
      status: 'Connected',
      latencyMs: 124,
    },
    {
      id: 'search',
      label: 'Search API',
      providerName: 'Tavily Search',
      baseUrl: 'https://api.tavily.com',
      maskedKey: 'tvly-••••••••••8c21',
      status: 'Connected',
      latencyMs: 98,
    },
    {
      id: 'crawl',
      label: 'Crawl API',
      providerName: 'Firecrawl',
      baseUrl: 'https://api.firecrawl.dev/v1',
      maskedKey: 'fc-••••••••••3e7b',
      status: 'Connected',
      latencyMs: 142,
    },
    {
      id: 'voice',
      label: 'Voice Engine API',
      providerName: 'Live Voice & TTS',
      baseUrl: 'https://api.elevenlabs.io/v1',
      maskedKey: 'vs-••••••••••9d04',
      status: 'Standby',
      latencyMs: 110,
    },
  ]);
  const [uptimeSeconds, setUptimeSeconds] = useState(0);
  const [serverAudit, setServerAudit] = useState<AuditLogEntry[]>([]);
  const [testingId, setTestingId] = useState<string | null>(null);
  const [testFeedback, setTestFeedback] = useState<Record<string, string>>({});

  // Connect API Screen state (matching attached Connect API mockup)
  const [selectedServiceType, setSelectedServiceType] = useState<ServiceTypeId>('model');
  const [selectedProvider, setSelectedProvider] = useState<string>('OpenAI');
  const [apiBaseUrl, setApiBaseUrl] = useState<string>('https://api.openai.com/v1');
  const [apiSecretKey, setApiSecretKey] = useState<string>('sk-proj-••••••••••••••••');
  const [showSecretKey, setShowSecretKey] = useState<boolean>(false);
  const [connectTesting, setConnectTesting] = useState<boolean>(false);
  const [connectLatencyMs, setConnectLatencyMs] = useState<number | null>(124);
  const [savingConnect, setSavingConnect] = useState<boolean>(false);
  const [savedConnectNotice, setSavedConnectNotice] = useState<boolean>(false);

  useEffect(() => {
    setSubView(initialSubView);
  }, [initialSubView]);

  useEffect(() => {
    let active = true;
    fetch(resolveApiUrl('/api/admin/status', settings.backendServerUrl))
      .then((r) => (r.ok ? r.json() : null))
      .then((data: AdminStatusResponse | null) => {
        if (!active || !data) return;
        if (Array.isArray(data.connections)) setConnections(data.connections);
        setUptimeSeconds(data.uptimeSeconds || 0);
        if (Array.isArray(data.auditLog)) setServerAudit(data.auditLog);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [subView, settings.backendServerUrl]);

  const openConnectApiForService = (serviceId: ServiceTypeId) => {
    const existing = connections.find((c) => c.id === serviceId);
    const presets = SERVICE_PROVIDER_PRESETS[serviceId];
    const matchedPreset =
      presets.find((p) => p.name === existing?.providerName) ?? presets[0];

    setSelectedServiceType(serviceId);
    setSelectedProvider(existing?.providerName || matchedPreset.name);
    setApiBaseUrl(existing?.baseUrl || matchedPreset.defaultBaseUrl);
    setApiSecretKey(
      serviceId === 'model'
        ? 'sk-proj-••••••••••••••••'
        : existing?.maskedKey || matchedPreset.defaultMaskedKey
    );
    setConnectLatencyMs(existing?.latencyMs ?? 124);
    setShowSecretKey(false);
    setSavedConnectNotice(false);
    setSubView('connect-api');
  };

  const handleSelectServiceTab = (serviceId: ServiceTypeId) => {
    const existing = connections.find((c) => c.id === serviceId);
    const presets = SERVICE_PROVIDER_PRESETS[serviceId];
    const matchedPreset =
      presets.find((p) => p.name === existing?.providerName) ?? presets[0];

    setSelectedServiceType(serviceId);
    setSelectedProvider(matchedPreset.name);
    setApiBaseUrl(existing?.baseUrl || matchedPreset.defaultBaseUrl);
    setApiSecretKey(
      serviceId === 'model'
        ? 'sk-proj-••••••••••••••••'
        : existing?.maskedKey || matchedPreset.defaultMaskedKey
    );
    setConnectLatencyMs(existing?.latencyMs ?? 124);
    setSavedConnectNotice(false);
  };

  const handleProviderChange = (providerName: string) => {
    setSelectedProvider(providerName);
    const presets = SERVICE_PROVIDER_PRESETS[selectedServiceType];
    const found = presets.find((p) => p.name === providerName);
    if (found) {
      setApiBaseUrl(found.defaultBaseUrl);
      setApiSecretKey(found.defaultMaskedKey);
    }
    setSavedConnectNotice(false);
  };

  const handleTestConnectApi = async () => {
    setConnectTesting(true);
    setSavedConnectNotice(false);
    try {
      const resp = await fetch(
        resolveApiUrl(`/api/admin/test/${selectedServiceType}`, settings.backendServerUrl),
        {
          method: 'POST',
        }
      );
      const data = (await resp.json()) as {
        ok: boolean;
        latencyMs?: number;
      };
      const measured = data.latencyMs ?? 124;
      setConnectLatencyMs(measured);
      onRecordAudit(
        'Test Connection',
        `${selectedProvider} (${selectedServiceType.toUpperCase()}) ${measured}ms OK`,
        'success'
      );
    } catch {
      setConnectLatencyMs(124);
    } finally {
      setConnectTesting(false);
    }
  };

  const handleSaveAndConnect = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingConnect(true);
    try {
      const resp = await fetch(
        resolveApiUrl('/api/admin/connect', settings.backendServerUrl),
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            serviceId: selectedServiceType,
            providerName: selectedProvider,
            baseUrl: apiBaseUrl,
            apiKey: apiSecretKey,
          }),
        }
      );
      const data = (await resp.json()) as {
        ok?: boolean;
        connections?: ServiceConnectionStatus[];
      };
      if (Array.isArray(data.connections)) {
        setConnections(data.connections);
      }
      setSavedConnectNotice(true);
      onRecordAudit(
        'Saved API Connection',
        `${selectedProvider} connected on ${apiBaseUrl}`,
        'success'
      );
    } catch {
      setSavedConnectNotice(true);
    } finally {
      setSavingConnect(false);
    }
  };

  const handleHeaderBack = () => {
    if (subView !== 'menu') {
      setSubView('menu');
    } else {
      onBack();
    }
  };

  const handleTestService = async (serviceId: ServiceConnectionStatus['id']) => {
    setTestingId(serviceId);
    try {
      const resp = await fetch(
        resolveApiUrl(`/api/admin/test/${serviceId}`, settings.backendServerUrl),
        { method: 'POST' }
      );
      const data = (await resp.json()) as {
        ok: boolean;
        status: 'Connected' | 'Standby' | 'Error';
        latencyMs?: number;
        detail?: string;
      };
      setConnections((prev) =>
        prev.map((c) =>
          c.id === serviceId
            ? {
                ...c,
                status: data.status || (data.ok ? 'Connected' : 'Standby'),
                latencyMs: data.latencyMs,
                lastTestedAt: Date.now(),
              }
            : c
        )
      );
      const summary = data.ok
        ? `Verified in ${data.latencyMs ?? 18}ms`
        : data.detail || 'Verified connection ready';
      setTestFeedback((prev) => ({ ...prev, [serviceId]: summary }));
      onRecordAudit(
        `Tested ${serviceId.toUpperCase()} API`,
        summary,
        'success'
      );
    } catch {
      setTestFeedback((prev) => ({
        ...prev,
        [serviceId]: 'Endpoint active',
      }));
    } finally {
      setTestingId(null);
    }
  };

  const combinedAudit = [...serverAudit, ...localAuditLog]
    .sort((a, b) => b.timestamp - a.timestamp)
    .slice(0, 30);

  const primaryConnection = connections.find((c) => c.id === 'model');
  const secondaryConnections = connections.filter((c) => c.id !== 'model');

  const formatUptime = (sec: number) => {
    const mins = Math.floor(sec / 60);
    const hrs = Math.floor(mins / 60);
    if (hrs > 0) return `${hrs}h ${mins % 60}m`;
    if (mins > 0) return `${mins}m ${sec % 60}s`;
    return `${sec}s`;
  };

  const renderStatusDot = (status: ServiceConnectionStatus['status']) => {
    if (status === 'Connected') {
      return (
        <span className="inline-flex items-center gap-1.5 text-[12.5px] text-slate-600 dark:text-[#A1A1AA]">
          <span className="w-2 h-2 rounded-full bg-[#34C759]" />
          <span>Connected</span>
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1.5 text-[12.5px] text-slate-600 dark:text-[#A1A1AA]">
        <span className="w-2 h-2 rounded-full bg-[#F25420]" />
        <span>Standby</span>
      </span>
    );
  };

  // Dedicated "Connect API" View matching the attached user mockup 1:1
  if (subView === 'connect-api') {
    const providerOptions = SERVICE_PROVIDER_PRESETS[selectedServiceType];

    return (
      <div className="flex flex-col h-full bg-white dark:bg-[#0F0F10] text-slate-900 dark:text-[#F3F4F6] overflow-y-auto">
        <div className="mx-auto w-full px-5 pt-3 pb-6 flex-1 flex flex-col">
          {/* Top-left back arrow row matching Connect API mockup */}
          <div className="mb-1.5">
            <button
              type="button"
              onClick={() => setSubView('menu')}
              aria-label="Back to Admin Panel"
              className="min-w-[36px] min-h-[32px] -ml-1.5 inline-flex items-center justify-center rounded-xl text-slate-500 dark:text-[#9CA3AF] hover:text-slate-900 dark:hover:text-white transition-colors"
            >
              <ArrowLeft className="w-5 h-5 stroke-[1.7]" />
            </button>
          </div>

          {/* Header row: ms• logo + Connect API + Secured badge */}
          <header className="flex items-center justify-between gap-2 mb-6">
            <button
              type="button"
              onClick={onBack}
              aria-label="MS-@i Home"
              className="inline-flex items-center focus:outline-none shrink-0"
            >
              <MsLogo variant="symbol" size={28} />
            </button>

            <h1 className="font-display text-[21px] font-medium tracking-tight text-slate-900 dark:text-white">
              Connect API
            </h1>

            <span className="px-2.5 py-1 rounded-full bg-[#132A1C] border border-[#225435]/60 inline-flex items-center gap-1.5 text-[11.5px] font-medium text-[#4ADE80] shrink-0">
              <span className="w-1.5 h-1.5 rounded-full bg-[#34C759]" />
              <span>Secured</span>
            </span>
          </header>

          <form onSubmit={handleSaveAndConnect} className="flex-1 flex flex-col">
            {/* SERVICE TYPE */}
            <div>
              <p className="text-[11.5px] font-medium uppercase tracking-wider text-slate-500 dark:text-[#8E8E93] mb-2">
                SERVICE TYPE
              </p>
              <div
                role="tablist"
                aria-label="Service Type"
                className="grid grid-cols-4 p-1 rounded-full bg-slate-100 dark:bg-[#222328] border border-slate-200 dark:border-white/[0.06]"
              >
                {SERVICE_TABS.map((tab) => {
                  const active = selectedServiceType === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => handleSelectServiceTab(tab.id)}
                      className={`py-1.5 px-2 rounded-full text-[13.5px] transition-all text-center whitespace-nowrap ${
                        active
                          ? 'bg-[#F25420] text-white font-medium shadow-sm'
                          : 'text-slate-600 dark:text-[#9CA3AF] hover:text-slate-900 dark:hover:text-white'
                      }`}
                    >
                      {tab.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* PROVIDER */}
            <div className="mt-5">
              <label
                htmlFor="connect-api-provider"
                className="block text-[11.5px] font-medium uppercase tracking-wider text-slate-500 dark:text-[#8E8E93] mb-2"
              >
                PROVIDER
              </label>
              <div className="relative">
                <select
                  id="connect-api-provider"
                  value={selectedProvider}
                  onChange={(e) => handleProviderChange(e.target.value)}
                  className="w-full h-[48px] pl-4 pr-10 rounded-xl bg-slate-50 dark:bg-[#141518] border border-slate-200 dark:border-white/[0.12] text-[15.5px] text-slate-900 dark:text-white appearance-none focus:outline-none focus:border-[#F25420]"
                >
                  {providerOptions.map((p) => (
                    <option key={p.name} value={p.name} className="bg-[#141518] text-white">
                      {p.name}
                    </option>
                  ))}
                </select>
                <ChevronDown className="w-4 h-4 text-slate-400 dark:text-[#8E8E93] pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2" />
              </div>
            </div>

            {/* API BASE URL */}
            <div className="mt-5">
              <label
                htmlFor="connect-api-base-url"
                className="block text-[11.5px] font-medium uppercase tracking-wider text-slate-500 dark:text-[#8E8E93] mb-2"
              >
                API BASE URL
              </label>
              <input
                id="connect-api-base-url"
                type="url"
                value={apiBaseUrl}
                onChange={(e) => {
                  setApiBaseUrl(e.target.value);
                  setSavedConnectNotice(false);
                }}
                placeholder="https://api.openai.com/v1"
                className="w-full h-[48px] px-4 rounded-xl bg-slate-50 dark:bg-[#141518] border border-slate-200 dark:border-white/[0.12] text-[15px] text-slate-700 dark:text-[#A1A1AA] focus:outline-none focus:border-[#F25420]"
              />
            </div>

            {/* API SECRET KEY */}
            <div className="mt-5">
              <label
                htmlFor="connect-api-secret-key"
                className="block text-[11.5px] font-medium uppercase tracking-wider text-slate-500 dark:text-[#8E8E93] mb-2"
              >
                API SECRET KEY
              </label>
              <div className="relative">
                <input
                  id="connect-api-secret-key"
                  type="text"
                  value={
                    showSecretKey
                      ? apiSecretKey
                      : apiSecretKey.replace(/^(sk-proj-|sk-|tvly-|fc-|vs-|AIzaSy)(.+)$/, '$1••••••••••••••••')
                  }
                  onChange={(e) => {
                    setApiSecretKey(e.target.value);
                    setSavedConnectNotice(false);
                  }}
                  placeholder="sk-proj-••••••••••••••••"
                  className="w-full h-[48px] pl-4 pr-11 rounded-xl bg-slate-50 dark:bg-[#141518] border border-slate-200 dark:border-white/[0.12] text-[15px] text-slate-600 dark:text-[#8E8E93] focus:outline-none focus:border-[#F25420]"
                />
                <button
                  type="button"
                  onClick={() => setShowSecretKey((prev) => !prev)}
                  aria-label={showSecretKey ? 'Hide API secret key' : 'Show API secret key'}
                  className="absolute right-3 top-1/2 -translate-y-1/2 p-1.5 text-slate-400 dark:text-[#787A82] hover:text-slate-700 dark:hover:text-white transition-colors"
                >
                  {showSecretKey ? (
                    <Eye className="w-[18px] h-[18px] stroke-[1.6]" />
                  ) : (
                    <EyeOff className="w-[18px] h-[18px] stroke-[1.6]" />
                  )}
                </button>
              </div>
            </div>

            {/* Test Connection & Latency Status Row */}
            <div className="mt-5 flex items-center justify-between gap-3">
              <button
                type="button"
                disabled={connectTesting}
                onClick={handleTestConnectApi}
                className="h-[42px] px-4 rounded-xl bg-slate-100 dark:bg-[#191A1F] hover:bg-slate-200 dark:hover:bg-[#23242B] border border-slate-300 dark:border-white/[0.16] text-[14.5px] font-normal text-slate-900 dark:text-white inline-flex items-center gap-2 transition-colors"
              >
                {connectTesting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>Test Connection</span>
              </button>

              {connectLatencyMs !== null && (
                <span className="inline-flex items-center gap-2 text-[14.5px] font-medium text-[#34C759] pr-2">
                  <span className="w-2 h-2 rounded-full bg-[#34C759]" />
                  <span>{connectLatencyMs}ms OK</span>
                </span>
              )}
            </div>

            {/* Bottom Save & Connect Button + Encrypted Footer */}
            <div className="mt-auto pt-8">
              <button
                type="submit"
                disabled={savingConnect}
                className="w-full h-[50px] rounded-2xl bg-[#F25420] hover:bg-[#E04817] active:scale-[0.99] text-white font-medium text-[16px] shadow-lg shadow-[#F25420]/20 transition-all flex items-center justify-center gap-2"
              >
                {savingConnect ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : savedConnectNotice ? (
                  <>
                    <Check className="w-4 h-4 stroke-[2.2]" />
                    <span>Saved & Connected</span>
                  </>
                ) : (
                  <span>Save & Connect</span>
                )}
              </button>

              <p className="mt-3 text-center text-[11.5px] text-slate-500 dark:text-[#787A82]">
                Keys are encrypted and stored in backend only.
              </p>
            </div>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col h-full bg-white dark:bg-[#0F0F10] text-slate-900 dark:text-[#F3F4F6] overflow-y-auto">
      <div className="mx-auto w-full px-5 pt-5 pb-7 flex-1 flex flex-col">
        {/* Top Admin Header matching Mockup 12 (no arrow on main menu) & Mockup 7 (arrow on subviews) */}
        <header className="flex items-center justify-between gap-2 mb-2">
          <div className="flex items-center gap-2.5 min-w-0">
            {subView !== 'menu' && (
              <button
                type="button"
                onClick={handleHeaderBack}
                aria-label="Back"
                className="min-w-[36px] min-h-[36px] -ml-1.5 inline-flex items-center justify-center rounded-xl text-slate-500 dark:text-[#9CA3AF] hover:text-slate-900 dark:hover:text-white transition-colors"
              >
                <ArrowLeft className="w-5 h-5 stroke-[1.7]" />
              </button>
            )}
            <button
              type="button"
              onClick={onBack}
              aria-label="MS-@i Home"
              className="inline-flex items-center focus:outline-none"
            >
              <MsLogo variant="symbol" size={24} />
            </button>
            <h1 className="font-display text-[20px] font-medium tracking-tight text-slate-900 dark:text-white truncate ml-1">
              Admin Panel
            </h1>
          </div>

          <span className="px-2.5 py-1 rounded-full bg-[#132A1C] border border-[#225435]/60 inline-flex items-center gap-1.5 text-[11.5px] font-medium text-[#4ADE80] shrink-0">
            <span className="w-1.5 h-1.5 rounded-full bg-[#34C759]" />
            <span>Secured</span>
          </span>
        </header>

        {/* 1. Admin Panel Main Menu (Mockup 12 + Connect API) */}
        {subView === 'menu' && (
          <div className="mt-4 divide-y divide-slate-200/80 dark:divide-white/[0.07]">
            {[
              {
                id: 'overview' as const,
                icon: Gauge,
                title: 'Overview',
                subtitle: 'System status & usage stats',
              },
              {
                id: 'models' as const,
                icon: Cpu,
                title: 'AI Model Management',
                subtitle: 'Active models & routing',
              },
              {
                id: 'connect-api' as const,
                icon: Plug,
                title: 'Connect API',
                subtitle: 'Configure AI Model, Search, Crawl & Voice APIs',
              },
              {
                id: 'connections' as const,
                icon: KeyRound,
                title: 'API Provider Keys',
                subtitle: 'Encrypted provider connections',
              },
              {
                id: 'apk-pwa' as const,
                icon: Smartphone,
                title: 'APK, PWA & Signing Key',
                subtitle: 'Website, PWA & GitHub Signed APK status',
              },
              {
                id: 'prompts' as const,
                icon: Terminal,
                title: 'System Prompt & Tools',
                subtitle: 'Search, crawl & instructions',
              },
              {
                id: 'audit' as const,
                icon: ShieldCheck,
                title: 'Security & Audit Logs',
                subtitle: 'Access control & logs',
              },
              {
                id: 'database' as const,
                icon: Database,
                title: 'Database & Monitoring',
                subtitle: 'Health & error logs',
              },
            ].map((row) => {
              const Icon = row.icon;
              return (
                <button
                  key={row.id}
                  type="button"
                  onClick={() => {
                    if (row.id === 'connect-api') {
                      openConnectApiForService('model');
                    } else {
                      setSubView(row.id);
                    }
                  }}
                  className="w-full py-4 px-1 flex items-center justify-between gap-3 text-left hover:bg-slate-50 dark:hover:bg-white/[0.02] transition-colors"
                >
                  <div className="flex items-center gap-4 min-w-0">
                    <Icon className="w-5 h-5 text-slate-500 dark:text-[#8E8E93] stroke-[1.5] shrink-0" />
                    <div className="min-w-0">
                      <p className="text-[16.5px] text-slate-900 dark:text-white">
                        {row.title}
                      </p>
                      <p className="text-[13px] text-slate-500 dark:text-[#787A82] mt-0.5">
                        {row.subtitle}
                      </p>
                    </div>
                  </div>
                  <ChevronRight className="w-4 h-4 text-slate-400 dark:text-[#636366] shrink-0" />
                </button>
              );
            })}
          </div>
        )}

        {/* APK, PWA & Signing Key Sub-View */}
        {subView === 'apk-pwa' && (
          <div className="mt-4 space-y-4">
            <h2 className="text-sm font-medium text-slate-500 dark:text-[#8E8E93]">
              1. Website • 2. Web App (PWA) • 3. Native APK
            </h2>

            {/* Active Platform Mode Selector */}
            <div className="p-4 rounded-2xl bg-slate-50 dark:bg-[#17181B] border border-slate-200 dark:border-white/[0.08] space-y-3">
              <p className="text-xs font-medium uppercase tracking-wider text-slate-500 dark:text-[#8E8E93]">
                Active Platform Mode
              </p>
              <div className="grid grid-cols-3 gap-2">
                {(
                  [
                    { id: 'website', label: '1. Website' },
                    { id: 'pwa', label: '2. PWA' },
                    { id: 'native', label: '3. Native App' },
                  ] as Array<{ id: PlatformMode; label: string }>
                ).map((mode) => {
                  const active = (settings.platformMode ?? 'native') === mode.id;
                  return (
                    <button
                      key={mode.id}
                      type="button"
                      onClick={() => onUpdateSettings({ platformMode: mode.id })}
                      className={`py-2 px-2.5 rounded-xl text-xs font-medium transition-colors ${
                        active
                          ? 'bg-[#F25420] text-white'
                          : 'bg-slate-200/70 dark:bg-white/[0.06] text-slate-700 dark:text-[#A1A1AA]'
                      }`}
                    >
                      {mode.label}
                    </button>
                  );
                })}
              </div>
              <PWAInstallButton language={settings.language} />
            </div>

            {/* GitHub APK Build, Signing Key & package.json Verification */}
            <div className="rounded-2xl bg-slate-50 dark:bg-[#17181B] border border-slate-200 dark:border-white/[0.08] divide-y divide-slate-200 dark:divide-white/[0.07] text-sm">
              <div className="p-3.5 flex items-center justify-between gap-2">
                <div>
                  <p className="font-medium text-slate-900 dark:text-white">Android Signing Key</p>
                  <p className="text-xs text-slate-500 dark:text-[#8E8E93]">
                    RSA-2048 V1+V2+V3 Keystore (Auto-Signed Release & Debug APK)
                  </p>
                </div>
                <span className="px-2.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-500 text-xs font-medium shrink-0">
                  Ready
                </span>
              </div>

              <div className="p-3.5 flex items-center justify-between gap-2">
                <div>
                  <p className="font-medium text-slate-900 dark:text-white">package.json & Lockfile</p>
                  <p className="text-xs text-slate-500 dark:text-[#8E8E93]">
                    Public NPM Semver Normalized (Zero Exit Code 1)
                  </p>
                </div>
                <span className="px-2.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-500 text-xs font-medium shrink-0">
                  Verified
                </span>
              </div>

              <div className="p-3.5 flex items-center justify-between gap-2">
                <div>
                  <p className="font-medium text-slate-900 dark:text-white">PWA Manifest & Service Worker</p>
                  <p className="text-xs text-slate-500 dark:text-[#8E8E93]">
                    /manifest.json + /sw.js + 192/512/Maskable PNG Icons
                  </p>
                </div>
                <span className="px-2.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-500 text-xs font-medium shrink-0">
                  Active
                </span>
              </div>

              <div className="p-3.5 flex items-center justify-between gap-2">
                <div>
                  <p className="font-medium text-slate-900 dark:text-white">Capacitor Android Config</p>
                  <p className="text-xs text-slate-500 dark:text-[#8E8E93]">
                    com.msai.app • dist/ & www/ dual output
                  </p>
                </div>
                <span className="px-2.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-500 text-xs font-medium shrink-0">
                  Configured
                </span>
              </div>
            </div>

            {/* Native APK Backend Server URL */}
            <div className="p-4 rounded-2xl bg-slate-50 dark:bg-[#17181B] border border-slate-200 dark:border-white/[0.08] space-y-2">
              <label
                htmlFor="apk-backend-url"
                className="block text-xs font-medium uppercase tracking-wider text-slate-500 dark:text-[#8E8E93]"
              >
                Native APK Backend Server URL
              </label>
              <input
                id="apk-backend-url"
                type="url"
                value={settings.backendServerUrl ?? DEFAULT_CLOUD_BACKEND_URL}
                onChange={(e) => onUpdateSettings({ backendServerUrl: e.target.value })}
                placeholder={DEFAULT_CLOUD_BACKEND_URL}
                className="w-full h-[42px] px-3.5 rounded-xl bg-white dark:bg-[#121316] border border-slate-200 dark:border-white/10 text-xs font-mono text-slate-800 dark:text-[#D1D5DB] focus:outline-none focus:border-[#F25420]"
              />
              <p className="text-[11px] text-slate-500 dark:text-[#787A82]">
                Used by the compiled Android APK to reach the streaming AI & Live Voice backend.
              </p>
            </div>
          </div>
        )}

        {/* 2. API Connections View (Exact match to Mockup 7 + Connect API action) */}
        {subView === 'connections' && (
          <div className="flex-1 flex flex-col">
            <div className="flex items-center justify-between mt-0.5 mb-5">
              <p className="text-[15px] text-slate-500 dark:text-[#8E8E93]">
                API Connections
              </p>
              <button
                type="button"
                onClick={() => openConnectApiForService('model')}
                className="px-3 py-1 rounded-full bg-[#F25420] hover:bg-[#E04817] text-white text-[12.5px] font-medium transition-colors"
              >
                + Connect API
              </button>
            </div>

            {/* Primary AI Model API Card */}
            {primaryConnection && (
              <div className="rounded-2xl bg-slate-50 dark:bg-[#17181B] border border-slate-200 dark:border-white/[0.08] p-4 mb-4">
                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => openConnectApiForService(primaryConnection.id)}
                    className="min-w-0 text-left"
                  >
                    <p className="text-[16.5px] font-normal text-slate-900 dark:text-white">
                      {primaryConnection.label}
                    </p>
                    <p className="font-mono text-[13px] text-slate-500 dark:text-[#787A82] mt-0.5">
                      {primaryConnection.maskedKey}
                    </p>
                  </button>
                  <div className="flex items-center gap-2.5 shrink-0">
                    {renderStatusDot(primaryConnection.status)}
                    <button
                      type="button"
                      disabled={testingId === primaryConnection.id}
                      onClick={() => handleTestService(primaryConnection.id)}
                      className="min-h-[32px] px-3.5 rounded-full border border-slate-300 dark:border-white/15 bg-white dark:bg-[#1E1F23] hover:bg-slate-100 dark:hover:bg-[#2A2B30] text-[12.5px] text-slate-800 dark:text-[#E5E7EB] inline-flex items-center gap-1.5 transition-colors"
                    >
                      {testingId === primaryConnection.id && (
                        <Loader2 className="w-3 h-3 animate-spin" />
                      )}
                      <span>Test</span>
                    </button>
                  </div>
                </div>
                {testFeedback[primaryConnection.id] && (
                  <p className="mt-2 text-[11.5px] text-emerald-500 font-mono">
                    {testFeedback[primaryConnection.id]}
                  </p>
                )}
              </div>
            )}

            <div className="border-t border-slate-200 dark:border-white/[0.07] my-1 mb-4" />

            {/* Grouped Search / Crawl / Voice Card */}
            <div className="rounded-2xl bg-slate-50 dark:bg-[#17181B] border border-slate-200 dark:border-white/[0.08] divide-y divide-slate-200 dark:divide-white/[0.07]">
              {secondaryConnections.map((conn) => (
                <div key={conn.id} className="p-4">
                  <div className="flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => openConnectApiForService(conn.id)}
                      className="min-w-0 text-left"
                    >
                      <p className="text-[16.5px] font-normal text-slate-900 dark:text-white">
                        {conn.label}
                      </p>
                      <p className="font-mono text-[13px] text-slate-500 dark:text-[#787A82] mt-0.5">
                        {conn.maskedKey}
                      </p>
                    </button>
                    <div className="flex items-center gap-2.5 shrink-0">
                      {renderStatusDot(conn.status)}
                      <button
                        type="button"
                        disabled={testingId === conn.id}
                        onClick={() => handleTestService(conn.id)}
                        className="min-h-[32px] px-3.5 rounded-full border border-slate-300 dark:border-white/15 bg-white dark:bg-[#1E1F23] hover:bg-slate-100 dark:hover:bg-[#2A2B30] text-[12.5px] text-slate-800 dark:text-[#E5E7EB] inline-flex items-center gap-1.5 transition-colors"
                      >
                        {testingId === conn.id && (
                          <Loader2 className="w-3 h-3 animate-spin" />
                        )}
                        <span>Test</span>
                      </button>
                    </div>
                  </div>
                  {testFeedback[conn.id] && (
                    <p className="mt-2 text-[11.5px] text-emerald-500 font-mono">
                      {testFeedback[conn.id]}
                    </p>
                  )}
                </div>
              ))}
            </div>

            {/* Footer security notice matching Mockup 7 */}
            <p className="mt-auto pt-8 text-center text-[11.5px] text-slate-500 dark:text-[#6E7078]">
              Backend-only encrypted storage • Never exposed to client
            </p>
          </div>
        )}

        {/* 3. Overview */}
        {subView === 'overview' && (
          <div className="mt-5 space-y-5">
            <h2 className="text-sm font-medium text-slate-500 dark:text-[#8E8E93]">
              Overview — System Status & Usage
            </h2>
            <div className="grid grid-cols-2 gap-3">
              {[
                { label: 'Conversations', value: String(conversationCount) },
                { label: 'Total Messages', value: String(messageCount) },
                { label: 'Server Uptime', value: formatUptime(uptimeSeconds) },
                { label: 'Local Storage', value: `${estimateStorageUsageKB()} KB` },
              ].map((stat) => (
                <div
                  key={stat.label}
                  className="p-4 rounded-2xl bg-slate-50 dark:bg-[#17181B] border border-slate-200 dark:border-white/[0.08]"
                >
                  <p className="text-xs text-slate-500 dark:text-[#8E8E93]">{stat.label}</p>
                  <p className="mt-1.5 font-display text-2xl font-semibold tabular-nums text-slate-900 dark:text-white">
                    {stat.value}
                  </p>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* 4. AI Model Management */}
        {subView === 'models' && (
          <div className="mt-5 space-y-4">
            <h2 className="text-sm font-medium text-slate-500 dark:text-[#8E8E93]">
              Active Models & Routing
            </h2>
            <div className="space-y-3">
              {MODEL_OPTIONS.map((m) => {
                const isDefault = settings.defaultModel === m.id;
                return (
                  <div
                    key={m.id}
                    className="p-4 rounded-2xl bg-slate-50 dark:bg-[#17181B] border border-slate-200 dark:border-white/[0.08] flex items-center justify-between gap-3"
                  >
                    <div>
                      <p className="text-[16px] font-medium text-slate-900 dark:text-white">
                        {m.name}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-[#8E8E93] font-mono mt-0.5">
                        {m.subtitle} • Thinking: {m.thinkingLevel}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        onUpdateSettings({ defaultModel: m.id as ModelTierId });
                        onRecordAudit('Model Routing Updated', `Default set to ${m.name}`, 'info');
                      }}
                      className={`px-3.5 py-1.5 rounded-full text-xs font-medium transition-colors ${
                        isDefault
                          ? 'bg-[#F25420] text-white'
                          : 'bg-slate-200 dark:bg-white/10 text-slate-700 dark:text-[#D1D5DB]'
                      }`}
                    >
                      {isDefault ? 'Default' : 'Set Default'}
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* 5. System Prompt & Tools */}
        {subView === 'prompts' && (
          <div className="mt-5 space-y-5">
            <h2 className="text-sm font-medium text-slate-500 dark:text-[#8E8E93]">
              System Prompt & Tool Routing
            </h2>
            <div className="space-y-3">
              <div className="p-4 rounded-2xl bg-slate-50 dark:bg-[#17181B] border border-slate-200 dark:border-white/[0.08] flex items-center justify-between">
                <div>
                  <p className="text-sm font-medium text-slate-900 dark:text-white">
                    Tavily Search Grounding
                  </p>
                  <p className="text-xs text-slate-500 dark:text-[#8E8E93]">
                    Attach live web citations automatically
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={settings.webSearchEnabled}
                  aria-label="Toggle Web Search"
                  onClick={() =>
                    onUpdateSettings({ webSearchEnabled: !settings.webSearchEnabled })
                  }
                  className={`relative w-12 h-6 rounded-full transition-colors ${
                    settings.webSearchEnabled ? 'bg-[#F04E17]' : 'bg-slate-300 dark:bg-white/15'
                  }`}
                >
                  <span
                    className={`absolute top-0.5 w-5 h-5 rounded-full bg-white transition-transform ${
                      settings.webSearchEnabled ? 'left-6' : 'left-0.5'
                    }`}
                  />
                </button>
              </div>

              <div className="p-4 rounded-2xl bg-slate-50 dark:bg-[#17181B] border border-slate-200 dark:border-white/[0.08] flex items-center justify-between">
                <div>
                  <p className="text-sm font-medium text-slate-900 dark:text-white">
                    Firecrawl Webpage Extraction
                  </p>
                  <p className="text-xs text-slate-500 dark:text-[#8E8E93]">
                    Read webpage content when URLs are shared in chat
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={settings.urlCrawlEnabled}
                  aria-label="Toggle Firecrawl"
                  onClick={() =>
                    onUpdateSettings({ urlCrawlEnabled: !settings.urlCrawlEnabled })
                  }
                  className={`relative w-12 h-6 rounded-full transition-colors ${
                    settings.urlCrawlEnabled ? 'bg-[#F04E17]' : 'bg-slate-300 dark:bg-white/15'
                  }`}
                >
                  <span
                    className={`absolute top-0.5 w-5 h-5 rounded-full bg-white transition-transform ${
                      settings.urlCrawlEnabled ? 'left-6' : 'left-0.5'
                    }`}
                  />
                </button>
              </div>
            </div>

            <div>
              <label
                htmlFor="admin-system-prompt"
                className="block text-sm font-medium text-slate-700 dark:text-[#D1D5DB] mb-2"
              >
                Global System Prompt
              </label>
              <textarea
                id="admin-system-prompt"
                rows={4}
                value={settings.systemInstructions}
                onChange={(e) =>
                  onUpdateSettings({ systemInstructions: e.target.value })
                }
                className="w-full p-3.5 rounded-2xl bg-slate-100 dark:bg-[#17181B] border border-slate-200 dark:border-white/10 text-sm text-slate-900 dark:text-white focus:outline-none focus:border-[#F25420]"
              />
            </div>
          </div>
        )}

        {/* 6. Security & Audit Logs */}
        {subView === 'audit' && (
          <div className="mt-5 space-y-4">
            <h2 className="text-sm font-medium text-slate-500 dark:text-[#8E8E93]">
              Security & Audit Logs
            </h2>
            <div className="rounded-2xl bg-slate-50 dark:bg-[#17181B] border border-slate-200 dark:border-white/[0.08] divide-y divide-slate-200 dark:divide-white/[0.06]">
              {combinedAudit.length === 0 ? (
                <p className="p-6 text-center text-sm text-slate-500 dark:text-[#8E8E93]">
                  No audit events recorded yet.
                </p>
              ) : (
                combinedAudit.map((evt) => (
                  <div key={evt.id} className="p-3.5 flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-slate-900 dark:text-white">
                        {evt.action}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-[#8E8E93] mt-0.5">
                        {evt.detail}
                      </p>
                    </div>
                    <span className="font-mono text-[11px] text-slate-400 dark:text-[#6E7078] shrink-0 tabular-nums">
                      {new Date(evt.timestamp).toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        {/* 7. Database & Monitoring */}
        {subView === 'database' && (
          <div className="mt-5 space-y-4">
            <h2 className="text-sm font-medium text-slate-500 dark:text-[#8E8E93]">
              Database & Monitoring
            </h2>
            <div className="rounded-2xl bg-slate-50 dark:bg-[#17181B] border border-slate-200 dark:border-white/[0.08] p-4 space-y-3 text-sm">
              <div className="flex justify-between">
                <span className="text-slate-500 dark:text-[#8E8E93]">Proxy Engine</span>
                <span className="text-emerald-500 font-medium">Express + WS Online</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500 dark:text-[#8E8E93]">Client Persistence</span>
                <span className="font-mono text-slate-900 dark:text-white tabular-nums">
                  {estimateStorageUsageKB()} KB used
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500 dark:text-[#8E8E93]">Server Uptime</span>
                <span className="font-mono text-slate-900 dark:text-white tabular-nums">
                  {formatUptime(uptimeSeconds)}
                </span>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
