import React, { useEffect, useState } from 'react';
import { Download } from 'lucide-react';

let deferredPromptEvent = null;

export default function InstallAppButton({ dark = false, compact = false }) {
  const [canInstall, setCanInstall] = useState(Boolean(deferredPromptEvent));
  const [installed, setInstalled] = useState(false);

  useEffect(() => {
    const isStandalone =
      window.matchMedia?.('(display-mode: standalone)').matches ||
      window.navigator.standalone === true;
    if (isStandalone) {
      setInstalled(true);
      return;
    }

    const onBeforeInstall = (e) => {
      e.preventDefault();
      deferredPromptEvent = e;
      setCanInstall(true);
    };
    const onInstalled = () => {
      deferredPromptEvent = null;
      setCanInstall(false);
      setInstalled(true);
    };

    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  if (installed || !canInstall) return null;

  const handleInstall = async () => {
    if (!deferredPromptEvent) return;
    deferredPromptEvent.prompt();
    const { outcome } = await deferredPromptEvent.userChoice;
    if (outcome === 'accepted') {
      deferredPromptEvent = null;
      setCanInstall(false);
      setInstalled(true);
    }
  };

  return (
    <button
      type="button"
      onClick={handleInstall}
      className={`inline-flex items-center gap-1.5 rounded-xl font-bold transition-colors ${
        compact ? 'px-2.5 py-1.5 text-[11px]' : 'px-3 py-2 text-xs'
      } ${
        dark
          ? 'bg-brand-500 hover:bg-brand-400 text-white'
          : 'bg-brand-500 hover:bg-brand-600 text-white shadow-sm'
      }`}
      title="Install TableSync as a standalone app"
    >
      <Download className="w-3.5 h-3.5" />
      <span className="hidden sm:inline">Install App</span>
    </button>
  );
}
