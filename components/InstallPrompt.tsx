'use client';

import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import Image from 'next/image';
import { Download, PlusSquare, Share, X } from 'lucide-react';
import { APP_NAME } from '@/utils/brand';

interface BeforeInstallPromptEvent extends Event {
    prompt: () => Promise<void>;
    userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

function getEnvironment() {
    const standalone = window.matchMedia('(display-mode: standalone)').matches
        || (navigator as Navigator & { standalone?: boolean }).standalone === true;
    const ios = /iPad|iPhone|iPod/.test(navigator.userAgent)
        || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    return (standalone ? 1 : 0) | (ios ? 2 : 0);
}

function subscribeEnvironment(callback: () => void) {
    const query = window.matchMedia('(display-mode: standalone)');
    query.addEventListener('change', callback);
    return () => query.removeEventListener('change', callback);
}

export default function InstallPrompt() {
    const environment = useSyncExternalStore(subscribeEnvironment, getEnvironment, () => 0);
    const [installed, setInstalled] = useState(false);
    const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
    const dialogRef = useRef<HTMLDialogElement>(null);
    const buttonRef = useRef<HTMLButtonElement>(null);
    const ios = (environment & 2) !== 0;

    useEffect(() => {
        const beforeInstall = (event: Event) => {
            event.preventDefault();
            setDeferredPrompt(event as BeforeInstallPromptEvent);
        };
        const appInstalled = () => { setInstalled(true); setDeferredPrompt(null); dialogRef.current?.close(); };
        window.addEventListener('beforeinstallprompt', beforeInstall);
        window.addEventListener('appinstalled', appInstalled);
        return () => {
            window.removeEventListener('beforeinstallprompt', beforeInstall);
            window.removeEventListener('appinstalled', appInstalled);
        };
    }, []);

    const openInstall = async () => {
        if (!ios && deferredPrompt) {
            const prompt = deferredPrompt;
            setDeferredPrompt(null);
            try {
                await prompt.prompt();
                const choice = await prompt.userChoice;
                if (choice.outcome === 'accepted') setInstalled(true);
                return;
            } catch { /* Offer browser menu instructions if the native prompt is unavailable. */ }
        }
        dialogRef.current?.showModal();
    };

    if ((environment & 1) !== 0 || installed) return null;

    return <>
        <button ref={buttonRef} type="button" onClick={() => void openInstall()} aria-label="Install app" title={`Install ${APP_NAME}`}
            className="inline-flex min-h-10 min-w-10 items-center justify-center gap-2 rounded-full border border-slate-200 px-2.5 text-xs font-medium text-slate-700 transition hover:bg-white dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-900 sm:px-3">
            <Download size={15} /><span className="hidden sm:inline">Install</span>
        </button>
        <dialog ref={dialogRef} aria-labelledby="install-title" aria-describedby="install-description"
            onClose={() => buttonRef.current?.focus()}
            onClick={(event) => {
                const bounds = event.currentTarget.getBoundingClientRect();
                if (event.target === event.currentTarget && (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom)) dialogRef.current?.close();
            }}
            className="install-dialog m-auto w-[calc(100%-2rem)] max-w-sm rounded-3xl border border-slate-200 bg-white p-6 text-slate-950 shadow-2xl backdrop:bg-slate-950/60 backdrop:backdrop-blur-sm dark:border-slate-700 dark:bg-slate-900 dark:text-white">
            <div className="flex items-start justify-between gap-4">
                <Image src="/apple-touch-icon.png" alt="" width={52} height={52} className="rounded-xl" />
                <button type="button" aria-label="Close installation instructions" onClick={() => dialogRef.current?.close()}
                    className="-mr-2 -mt-2 grid h-11 w-11 place-items-center rounded-full text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"><X size={18} /></button>
            </div>
            <h2 id="install-title" className="mt-5 text-xl font-semibold tracking-tight">Install {APP_NAME}</h2>
            <p id="install-description" className="mt-2 text-sm leading-6 text-slate-500 dark:text-slate-400">Add it to your Home Screen for quick access and offline use.</p>
            {ios ? <ol className="mt-5 space-y-4 text-sm leading-6">
                <li className="flex gap-3"><span className="install-step">1</span><span>In Safari, tap <strong className="inline-flex items-center gap-1"><Share size={15} /> Share</strong>. It may be inside the <strong>More (…)</strong> menu.</span></li>
                <li className="flex gap-3"><span className="install-step">2</span><span>Scroll down and tap <strong className="inline-flex items-center gap-1"><PlusSquare size={15} /> Add to Home Screen</strong>.</span></li>
                <li className="flex gap-3"><span className="install-step">3</span><span>Keep <strong>Open as Web App</strong> enabled if shown, then tap <strong>Add</strong>.</span></li>
            </ol> : <div className="mt-5 rounded-xl bg-slate-50 p-4 text-sm leading-6 dark:bg-slate-800">
                Open your browser’s menu and choose <strong>Install app</strong> or <strong>Add to Home Screen</strong>. On a Mac, Safari offers <strong>File → Add to Dock</strong>.
            </div>}
            <p className="mt-5 border-t border-slate-200 pt-4 text-xs leading-5 text-slate-500 dark:border-slate-700 dark:text-slate-400">Open the app online once before using it offline. Your current collage autosaves on this device. Wait for “Saved” before closing, and export important work as a backup.</p>
            <button type="button" onClick={() => dialogRef.current?.close()} className="mt-5 min-h-11 w-full rounded-xl bg-slate-950 text-sm font-semibold text-white hover:bg-slate-800 dark:bg-blue-500 dark:hover:bg-blue-400">Got it</button>
        </dialog>
    </>;
}
