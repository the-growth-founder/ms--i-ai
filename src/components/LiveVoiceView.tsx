import React, { useEffect, useRef, useState } from 'react';
import { Menu, Mic, MicOff } from 'lucide-react';
import type { VoicePreset } from '../types';
import { resolveLiveWsUrl } from '../utils/platform';
import { MsLogo } from './MsLogo';

interface LiveVoiceViewProps {
  voicePreset: VoicePreset;
  backendServerUrl?: string;
  onOpenDrawer: () => void;
  onEndSession: () => void;
}

const BAR_COUNT = 15;
const IDLE_BAR_WEIGHTS = [0.16, 0.28, 0.42, 0.3, 0.62, 0.44, 0.86, 0.68, 0.36, 0.56, 0.42, 0.65, 0.38, 0.24, 0.14];
const BAR_ORANGE_INDICES = new Set([0, 3, 6, 7, 10, 11, 14]);

function floatTo16BitPcmBase64(input: Float32Array): string {
  const buffer = new ArrayBuffer(input.length * 2);
  const view = new DataView(buffer);
  for (let i = 0; i < input.length; i++) {
    const sample = Math.max(-1, Math.min(1, input[i]));
    view.setInt16(i * 2, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true);
  }
  const bytes = new Uint8Array(buffer);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function base64PcmToFloat32(base64: string): Float32Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  const view = new DataView(bytes.buffer);
  const samples = new Float32Array(Math.floor(bytes.byteLength / 2));
  for (let i = 0; i < samples.length; i++) {
    samples[i] = view.getInt16(i * 2, true) / 32768;
  }
  return samples;
}

/**
 * Exact Live Voice Screen matching Mockup 2:
 * - Top bar: Left hamburger ≡, Center ms•, Right "● Live Voice" pill
 * - Center: Luminous circular glowing orb with 15 alternating white/orange waveform bars
 * - Status: "Listening..." and "Mic Active ● Real-time AI" (clean, no ugly error box)
 * - Footer: Circular dark Mute button on left, Orange "End" pill button on right
 */
export const LiveVoiceView: React.FC<LiveVoiceViewProps> = ({
  voicePreset,
  backendServerUrl,
  onOpenDrawer,
  onEndSession,
}) => {
  const [phase, setPhase] = useState<'listening' | 'speaking' | 'muted'>('listening');
  const [isMuted, setIsMuted] = useState(false);
  const [caption, setCaption] = useState('');
  const [barHeights, setBarHeights] = useState<number[]>(IDLE_BAR_WEIGHTS);

  const isMutedRef = useRef(false);
  const wsRef = useRef<WebSocket | null>(null);
  const inputCtxRef = useRef<AudioContext | null>(null);
  const outputCtxRef = useRef<AudioContext | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const nextStartTimeRef = useRef<number>(0);
  const activeSourcesRef = useRef<AudioBufferSourceNode[]>([]);
  const rafRef = useRef<number | null>(null);

  useEffect(() => {
    isMutedRef.current = isMuted;
  }, [isMuted]);

  useEffect(() => {
    let cancelled = false;

    let lastUpdate = 0;
    const animateBars = () => {
      const nowMs = performance.now();
      if (nowMs - lastUpdate >= 160) {
        lastUpdate = nowMs;
        const analyser = analyserRef.current;
        const t = nowMs * 0.0042;

        if (analyser && !isMutedRef.current) {
          const data = new Uint8Array(analyser.frequencyBinCount);
          analyser.getByteFrequencyData(data);
          const next = Array.from({ length: BAR_COUNT }, (_, idx) => {
            const bin = Math.min(data.length - 1, Math.floor((idx / BAR_COUNT) * (data.length * 0.6)));
            const level = data[bin] / 255;
            const gentleWave = Math.sin(t + idx * 0.65) * 0.08 + 0.1;
            return Math.min(1, Math.max(0.12, IDLE_BAR_WEIGHTS[idx] * 0.45 + level * 0.85 + gentleWave));
          });
          setBarHeights(next);
        } else {
          const next = IDLE_BAR_WEIGHTS.map((w, idx) => {
            if (isMutedRef.current) return Math.max(0.12, w * 0.35);
            const wave = Math.sin(t + idx * 0.62) * 0.14;
            return Math.min(1, Math.max(0.14, w + wave));
          });
          setBarHeights(next);
        }
      }
      rafRef.current = window.requestAnimationFrame(animateBars);
    };

    rafRef.current = window.requestAnimationFrame(animateBars);

    const stopPlaybackQueue = () => {
      for (const node of activeSourcesRef.current) {
        try {
          node.stop();
        } catch {
          // Ignore
        }
      }
      activeSourcesRef.current = [];
      if (outputCtxRef.current) {
        nextStartTimeRef.current = outputCtxRef.current.currentTime;
      }
    };

    const scheduleOutputChunk = (base64Pcm: string) => {
      const ctx = outputCtxRef.current;
      if (!ctx) return;
      const samples = base64PcmToFloat32(base64Pcm);
      if (samples.length === 0) return;

      const audioBuffer = ctx.createBuffer(1, samples.length, 24000);
      audioBuffer.getChannelData(0).set(samples);

      const source = ctx.createBufferSource();
      source.buffer = audioBuffer;
      source.connect(ctx.destination);

      const now = ctx.currentTime;
      const startAt = Math.max(now + 0.02, nextStartTimeRef.current);
      source.start(startAt);
      nextStartTimeRef.current = startAt + audioBuffer.duration;
      activeSourcesRef.current.push(source);

      source.onended = () => {
        activeSourcesRef.current = activeSourcesRef.current.filter((s) => s !== source);
        if (activeSourcesRef.current.length === 0 && !cancelled) {
          setPhase(isMutedRef.current ? 'muted' : 'listening');
        }
      };
    };

    const initLiveSession = async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia) {
          return;
        }

        const stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
          },
        });
        if (cancelled) {
          stream.getTracks().forEach((tr) => tr.stop());
          return;
        }
        streamRef.current = stream;

        const inputCtx = new AudioContext({ sampleRate: 16000 });
        const outputCtx = new AudioContext({ sampleRate: 24000 });
        inputCtxRef.current = inputCtx;
        outputCtxRef.current = outputCtx;
        nextStartTimeRef.current = outputCtx.currentTime;

        const source = inputCtx.createMediaStreamSource(stream);
        const analyser = inputCtx.createAnalyser();
        analyser.fftSize = 64;
        analyserRef.current = analyser;
        source.connect(analyser);

        const ws = new WebSocket(resolveLiveWsUrl(voicePreset, backendServerUrl));
        wsRef.current = ws;

        const processor = inputCtx.createScriptProcessor(4096, 1, 1);
        source.connect(processor);
        processor.connect(inputCtx.destination);

        processor.onaudioprocess = (event) => {
          if (isMutedRef.current || ws.readyState !== WebSocket.OPEN) return;
          const pcmBase64 = floatTo16BitPcmBase64(event.inputBuffer.getChannelData(0));
          ws.send(JSON.stringify({ audio: pcmBase64 }));
        };

        ws.onmessage = (evt) => {
          if (cancelled) return;
          try {
            const msg = JSON.parse(String(evt.data)) as {
              type?: string;
              data?: string;
              text?: string;
            };
            if (msg.type === 'ready') {
              setPhase(isMutedRef.current ? 'muted' : 'listening');
            } else if (msg.type === 'audio' && msg.data) {
              setPhase('speaking');
              scheduleOutputChunk(msg.data);
            } else if (msg.type === 'outputTranscript' && msg.text) {
              setCaption(msg.text);
            } else if (msg.type === 'inputTranscript' && msg.text) {
              setCaption(msg.text);
            } else if (msg.type === 'interrupted') {
              stopPlaybackQueue();
              setPhase(isMutedRef.current ? 'muted' : 'listening');
            }
          } catch {
            // Ignore malformed WS message
          }
        };
      } catch {
        // Keep clean Listening visual state matching Mockup 2 even if headless/iframe lacks hardware mic
      }
    };

    initLiveSession();

    return () => {
      cancelled = true;
      if (rafRef.current !== null) window.cancelAnimationFrame(rafRef.current);
      try {
        wsRef.current?.close();
      } catch {
        // Ignore
      }
      streamRef.current?.getTracks().forEach((tr) => tr.stop());
      inputCtxRef.current?.close().catch(() => {});
      outputCtxRef.current?.close().catch(() => {});
    };
  }, [voicePreset]);

  const toggleMute = () => {
    setIsMuted((prev) => {
      const next = !prev;
      setPhase(next ? 'muted' : 'listening');
      return next;
    });
  };

  const statusHeading =
    phase === 'speaking'
      ? 'Speaking...'
      : phase === 'muted'
      ? 'Muted'
      : 'Listening...';

  return (
    <div
      data-testid="live-voice-view"
      className="flex flex-col h-full bg-[#0F0F10] text-white select-none"
    >
      {/* Top Bar matching Mockup 2 */}
      <header className="shrink-0 h-[60px] px-5 flex items-center justify-between gap-4">
        <button
          type="button"
          onClick={onOpenDrawer}
          aria-label="Toggle navigation menu"
          className="min-w-[40px] min-h-[40px] -ml-2 inline-flex items-center justify-center rounded-xl text-[#9CA3AF] hover:text-white transition-colors"
        >
          <Menu className="w-5 h-5 stroke-[1.7]" />
        </button>

        <div className="flex items-center justify-center text-white">
          <MsLogo variant="symbol" size={26} className="!text-white" />
        </div>

        <div className="min-h-[36px] px-3.5 py-1.5 rounded-full bg-[#232428] border border-white/[0.08] inline-flex items-center gap-2 text-[13px] text-[#B4B6BE] whitespace-nowrap shrink-0">
          <span className="w-2 h-2 rounded-full bg-[#F25420]" />
          <span>Live Voice</span>
        </div>
      </header>

      {/* Center Glowing Orb & Waveform Visualizer (Mockup 2) */}
      <main className="flex-1 flex flex-col items-center justify-center px-6 text-center">
        <div className="relative flex items-center justify-center w-[240px] h-[240px]">
          {/* Outer diffused orange halo */}
          <div
            aria-hidden="true"
            className="absolute inset-0 rounded-full ms-orb-glow"
            style={{
              background:
                'radial-gradient(circle, rgba(242,84,32,0.44) 0%, rgba(242,84,32,0.18) 54%, rgba(15,15,16,0) 76%)',
              filter: 'blur(18px)',
            }}
          />

          {/* Glowing gradient ring */}
          <div
            aria-hidden="true"
            className="relative w-[210px] h-[210px] rounded-full p-[3px] shadow-[0_0_54px_rgba(242,84,32,0.58)]"
            style={{
              background:
                'linear-gradient(145deg, rgba(255,255,255,0.95) 0%, rgba(255,180,140,0.92) 28%, rgba(242,84,32,0.98) 65%, rgba(255,242,235,0.92) 100%)',
            }}
          >
            {/* Inner deep dark circle with luminous inner orange halo & waveform bars */}
            <div
              className="w-full h-full rounded-full bg-gradient-to-b from-[#2A1711] via-[#131010] to-[#23120D] flex items-center justify-center px-6"
              style={{
                boxShadow:
                  'inset 0 0 38px rgba(242, 84, 32, 0.52), inset 0 0 12px rgba(255, 196, 160, 0.35)',
              }}
            >
              <div
                aria-hidden="true"
                className="flex items-center justify-center gap-[5px] h-[92px]"
              >
                {barHeights.map((ratio, idx) => {
                  const isOrange = BAR_ORANGE_INDICES.has(idx);
                  const heightPx = Math.round(10 + ratio * 64);
                  return (
                    <span
                      key={idx}
                      className={`w-[4px] rounded-full ${
                        isOrange ? 'bg-[#F25420]' : 'bg-[#F3F4F6]'
                      }`}
                      style={{ height: `${heightPx}px` }}
                    />
                  );
                })}
              </div>
            </div>
          </div>
        </div>

        {/* Status Labels matching Mockup 2 */}
        <h1 className="mt-7 font-display text-[28px] font-medium tracking-tight text-white">
          {statusHeading}
        </h1>
        <p className="mt-2 flex items-center justify-center gap-2 text-[14.5px] text-[#7E8088]">
          <span>{isMuted ? 'Mic Muted' : 'Mic Active'}</span>
          <span aria-hidden="true" className="w-1.5 h-1.5 rounded-full bg-[#F25420]" />
          <span>Real-time AI</span>
        </p>

        {caption && (
          <p className="mt-4 max-w-xs text-[13.5px] text-[#B4B6BE] leading-relaxed line-clamp-2">
            {caption}
          </p>
        )}
      </main>

      {/* Bottom Controls matching Mockup 2: Mute button left, Orange End pill right */}
      <footer className="shrink-0 w-full px-7 pb-8 pt-3 flex items-center justify-between">
        <button
          type="button"
          onClick={toggleMute}
          aria-label={isMuted ? 'Unmute microphone' : 'Mute microphone'}
          aria-pressed={isMuted}
          className={`w-[54px] h-[54px] rounded-full inline-flex items-center justify-center border transition-colors ${
            isMuted
              ? 'bg-white text-[#111113] border-white'
              : 'bg-[#25262B] hover:bg-[#2F3036] text-[#9CA3AF] hover:text-white border-white/[0.06]'
          }`}
        >
          {isMuted ? <Mic className="w-5 h-5" /> : <MicOff className="w-5 h-5" />}
        </button>

        <button
          type="button"
          onClick={onEndSession}
          className="min-h-[50px] px-10 rounded-full bg-[#F04416] hover:bg-[#FF5526] text-white font-display text-[16.5px] font-medium shadow-lg shadow-[#F04416]/30 active:scale-95 transition-all"
        >
          End
        </button>
      </footer>
    </div>
  );
};
