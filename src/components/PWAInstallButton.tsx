import React, { useState } from 'react';
import { Download, Share, WifiOff, X } from 'lucide-react';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  compact?: boolean;
  language?: 'en' | 'bn';
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  compact = false,
  language = 'en',
}) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuideModal, setShowGuideModal] = useState(false);

  if (isInstalled) {
    return null;
  }

  const handleClick = async () => {
    if (isInstallable) {
      await install();
    } else {
      setShowGuideModal(true);
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        className={
          compact
            ? 'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#F25420]/15 hover:bg-[#F25420]/25 border border-[#F25420]/30 text-[12.5px] font-medium text-[#F25420] transition-colors'
            : 'w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-[#F25420]/15 hover:bg-[#F25420]/25 border border-[#F25420]/30 flex items-center justify-between gap-2 text-[14px] font-medium text-[#F25420] transition-colors'
        }
      >
        <span className="inline-flex items-center gap-2">
          <Download className="w-4 h-4 shrink-0" />
          <span>
            {language === 'bn'
              ? isIOS
                ? 'iOS অ্যাপ ইনস্টল করুন'
                : 'PWA অ্যাপ ইনস্টল করুন'
              : isIOS
              ? 'Install on iOS'
              : 'Install Web App (PWA)'}
          </span>
        </span>
        {!compact && (
          <span className="text-[11px] uppercase tracking-wider px-2 py-0.5 rounded-full bg-[#F25420] text-white">
            PWA
          </span>
        )}
      </button>

      {showGuideModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Install Web App Guide"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-xs p-4"
        >
          <div className="w-full max-w-xs rounded-2xl bg-white dark:bg-[#18191D] border border-slate-200 dark:border-white/10 p-5 shadow-2xl text-slate-900 dark:text-white">
            <div className="flex items-center justify-between gap-2 mb-3">
              <h3 className="font-display text-[17px] font-medium">
                {isIOS ? 'Install on iPhone / iPad' : 'Install MS-@i Web App'}
              </h3>
              <button
                type="button"
                onClick={() => setShowGuideModal(false)}
                aria-label="Close install guide"
                className="p-1 rounded-lg text-slate-400 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {isIOS ? (
              <div className="space-y-2.5 text-[13.5px] text-slate-600 dark:text-[#A1A1AA]">
                <p className="flex items-center gap-2">
                  <Share className="w-4 h-4 text-[#F25420] shrink-0" />
                  <span>
                    1. Tap the <strong>Share</strong> button in Safari toolbar.
                  </span>
                </p>
                <p>
                  2. Scroll down and tap <strong>Add to Home Screen</strong>.
                </p>
              </div>
            ) : (
              <div className="space-y-2 text-[13.5px] text-slate-600 dark:text-[#A1A1AA]">
                <p>
                  1. Open this app URL in <strong>Chrome</strong> or <strong>Edge</strong>.
                </p>
                <p>
                  2. Tap the browser menu or address bar <strong>Install App / Add to Home Screen</strong> icon.
                </p>
              </div>
            )}
            <button
              type="button"
              onClick={() => setShowGuideModal(false)}
              className="mt-4 w-full py-2.5 rounded-xl bg-[#F25420] hover:bg-[#E04817] text-white text-sm font-medium transition-colors"
            >
              Got it
            </button>
          </div>
        </div>
      )}
    </>
  );
};

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-4 left-1/2 -translate-x-1/2 z-50 inline-flex items-center gap-2 rounded-full bg-amber-500/95 px-3.5 py-1.5 text-xs font-medium text-white shadow-lg"
    >
      <WifiOff className="w-3.5 h-3.5" />
      <span>Offline Mode — Cached PWA shell active</span>
    </div>
  );
};
