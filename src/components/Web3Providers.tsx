'use client';

import { useEffect, useState, type ReactNode } from 'react';
import { RainbowKitProvider, lightTheme } from '@rainbow-me/rainbowkit';
import '@rainbow-me/rainbowkit/styles.css';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { WagmiProvider } from 'wagmi';
import { polygonAmoy } from 'wagmi/chains';
import { wagmiConfig } from '../lib/wagmi';

const signetRainbowTheme = lightTheme({
  accentColor: '#1D4ED8',
  accentColorForeground: '#FFFFFF',
  borderRadius: 'medium',
  fontStack: 'system',
  overlayBlur: 'small',
});

function isProposalExpiredValue(value: unknown): boolean {
  if (typeof value === 'string') {
    return value === 'Proposal expired';
  }
  if (value instanceof Error) {
    return value.message === 'Proposal expired';
  }
  if (value && typeof value === 'object') {
    const rec = value as Record<string, unknown>;
    if (rec.message === 'Proposal expired' || rec.msg === 'Proposal expired') {
      return true;
    }
    if (rec.err && typeof rec.err === 'object') {
      return (rec.err as Record<string, unknown>).message === 'Proposal expired';
    }
  }
  return false;
}

function pruneExpiredWalletConnectProposals() {
  try {
    const nowMs = Date.now();
    const keysToCheck: string[] = [];
    for (let i = 0; i < window.localStorage.length; i += 1) {
      const key = window.localStorage.key(i);
      if (key && key.startsWith('wc@2:client:') && key.includes('proposal')) {
        keysToCheck.push(key);
      }
    }
    for (const key of keysToCheck) {
      const raw = window.localStorage.getItem(key);
      if (!raw) continue;
      const parsed: unknown = JSON.parse(raw);
      if (!Array.isArray(parsed)) continue;
      const kept = parsed.filter((entry) => {
        if (!entry || typeof entry !== 'object') return false;
        const rec = entry as Record<string, unknown>;
        const expirySec =
          typeof rec.expiryTimestamp === 'number'
            ? rec.expiryTimestamp
            : typeof rec.expiry === 'number'
              ? rec.expiry
              : null;
        return expirySec === null || expirySec * 1000 > nowMs;
      });
      if (kept.length === 0) {
        window.localStorage.removeItem(key);
      } else if (kept.length !== parsed.length) {
        window.localStorage.setItem(key, JSON.stringify(kept));
      }
    }
  } catch {
    // Ignore storage access or JSON parsing errors in restricted browsing contexts.
  }
}

export function Web3Providers({ children }: { children: ReactNode }) {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            refetchOnWindowFocus: false,
            retry: 1,
          },
        },
      })
  );

  // WalletConnect emits a background rejection and logger.error when an unscanned QR proposal expires.
  useEffect(() => {
    pruneExpiredWalletConnectProposals();

    function handleUnhandledRejection(event: PromiseRejectionEvent) {
      if (isProposalExpiredValue(event.reason)) {
        event.preventDefault();
        event.stopImmediatePropagation();
      }
    }

    const originalConsoleError = console.error;
    const wrappedConsoleError: typeof console.error = (...args) => {
      if (args.length > 0 && args.length <= 2 && args.some(isProposalExpiredValue)) {
        return;
      }
      originalConsoleError(...args);
    };

    console.error = wrappedConsoleError;
    window.addEventListener('unhandledrejection', handleUnhandledRejection, { capture: true });

    return () => {
      window.removeEventListener('unhandledrejection', handleUnhandledRejection, { capture: true });
      if (console.error === wrappedConsoleError) {
        console.error = originalConsoleError;
      }
    };
  }, []);

  return (
    <WagmiProvider config={wagmiConfig}>
      <QueryClientProvider client={queryClient}>
        <RainbowKitProvider initialChain={polygonAmoy} theme={signetRainbowTheme} modalSize="compact">
          {children}
        </RainbowKitProvider>
      </QueryClientProvider>
    </WagmiProvider>
  );
}
