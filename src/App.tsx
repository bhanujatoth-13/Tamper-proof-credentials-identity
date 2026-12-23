'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { useAccountModal, useConnectModal } from '@rainbow-me/rainbowkit';
import { formatUnits } from 'viem';
import { useAccount, useBalance } from 'wagmi';
import {
  LayoutDashboard,
  FolderKey,
  FilePlus2,
  KeyRound,
  FileSearch,
  ShieldOff,
  LogOut,
  Menu,
  X,
  Link2,
} from 'lucide-react';
import type {
  AppView,
  CredentialRecord,
  IssuerIdentity,
  RevocationRecord,
  SignedCredentialEnvelope,
} from './types';
import { auth, signInWithGoogle, signOutUser, testConnection } from './lib/firebase';
import {
  ensureUserProfile,
  listMyCredentials,
  listMyIssuers,
  listMyRevocations,
} from './lib/registry';
import {
  EVM_NETWORKS,
  getNetworkConfig,
  type NetworkKey,
  type WalletSession,
} from './lib/polygon';
import { recordToEnvelope } from './lib/crypto';
import { ErrorBoundary } from './components/ErrorBoundary';
import { LandingPage } from './components/LandingPage';
import { OverviewView } from './components/OverviewView';
import { VaultView } from './components/VaultView';
import { IssueView } from './components/IssueView';
import { IssuersView } from './components/IssuersView';
import { VerifyView } from './components/VerifyView';
import { RevocationsView } from './components/RevocationsView';
import { Web3NetworkView } from './components/Web3NetworkView';
import { SignetEmblem } from './components/CertificateCard';

const NAV_ITEMS: Array<{ id: AppView; label: string; icon: typeof LayoutDashboard }> = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'vault', label: 'Credential Vault', icon: FolderKey },
  { id: 'issue', label: 'Issue Credential', icon: FilePlus2 },
  { id: 'issuers', label: 'Issuer Keys', icon: KeyRound },
  { id: 'verify', label: 'Verify & Tamper Lab', icon: FileSearch },
  { id: 'network', label: 'Networks & IPFS', icon: Link2 },
  { id: 'revocations', label: 'Revocation Log', icon: ShieldOff },
];

const VIEW_LABELS: Record<AppView, string> = {
  overview: 'Overview',
  vault: 'Credential Vault',
  issue: 'Issue Credential',
  issuers: 'Issuer Keys & Identity',
  verify: 'Verify & Tamper Lab',
  network: 'Blockchain & IPFS',
  revocations: 'Revocation Log',
};

function SignetApp() {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [signingIn, setSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [urlVerifyId, setUrlVerifyId] = useState<string | null>(null);

  const [publicVerifierOpen, setPublicVerifierOpen] = useState<boolean>(false);
  const [activeView, setActiveView] = useState<AppView>('overview');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [issuers, setIssuers] = useState<IssuerIdentity[]>([]);
  const [credentials, setCredentials] = useState<CredentialRecord[]>([]);
  const [revocations, setRevocations] = useState<RevocationRecord[]>([]);
  const [loadingData, setLoadingData] = useState(false);
  const [dataError, setDataError] = useState<string | null>(null);

  const { address: walletAddress, chainId: walletChainId, isConnected: walletConnected } = useAccount();
  const { data: walletBalance } = useBalance({
    address: walletAddress,
    chainId: walletChainId,
    query: { enabled: Boolean(walletAddress) },
  });
  const { openConnectModal } = useConnectModal();
  const { openAccountModal } = useAccountModal();

  const wallet: WalletSession | null = useMemo(() => {
    if (!walletConnected || !walletAddress || !walletChainId) return null;
    const networkKey: NetworkKey | null =
      walletChainId === EVM_NETWORKS.amoy.chainIdDecimal
        ? 'amoy'
        : walletChainId === EVM_NETWORKS.sepolia.chainIdDecimal
          ? 'sepolia'
          : null;
    const balancePol = walletBalance
      ? Number(formatUnits(walletBalance.value, walletBalance.decimals)).toFixed(4)
      : '—';
    return {
      address: walletAddress,
      chainId: walletChainId,
      balancePol,
      isAmoy: walletChainId === EVM_NETWORKS.amoy.chainIdDecimal,
      networkKey,
    };
  }, [walletConnected, walletAddress, walletChainId, walletBalance]);

  const [selectedCredential, setSelectedCredential] = useState<CredentialRecord | null>(null);
  const [verifierEnvelope, setVerifierEnvelope] = useState<SignedCredentialEnvelope | null>(null);
  const [verifierId, setVerifierId] = useState<string | null>(null);
  const [verifierChainTxHash, setVerifierChainTxHash] = useState<string | null>(null);
  const [verifierChainId, setVerifierChainId] = useState<string | null>(null);
  const [verifierIpfsCid, setVerifierIpfsCid] = useState<string | null>(null);

  // Read ?verify=<id> query param on the client only (avoids Next.js SSR mismatch)
  useEffect(() => {
    const verifyParam = new URLSearchParams(window.location.search).get('verify');
    if (verifyParam) {
      setUrlVerifyId(verifyParam);
      setVerifierId(verifyParam);
      setPublicVerifierOpen(true);
      setActiveView('verify');
    }
  }, []);

  // Startup connectivity check + auth listener
  useEffect(() => {
    void testConnection();
    const unsub = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
    });
    return unsub;
  }, []);

  const refreshData = useCallback(async (uid: string) => {
    setLoadingData(true);
    setDataError(null);
    try {
      const [issList, credList, revList] = await Promise.all([
        listMyIssuers(uid),
        listMyCredentials(uid),
        listMyRevocations(uid),
      ]);
      setIssuers(issList);
      setCredentials(credList);
      setRevocations(revList);
    } catch (err) {
      setDataError(
        err instanceof Error ? err.message : 'Unable to load registry records from Firestore.'
      );
    } finally {
      setLoadingData(false);
    }
  }, []);

  useEffect(() => {
    if (!authReady || !user) {
      setIssuers([]);
      setCredentials([]);
      setRevocations([]);
      setDataError(null);
      return;
    }

    let cancelled = false;
    (async () => {
      try {
        await ensureUserProfile(user);
        if (!cancelled) {
          await refreshData(user.uid);
        }
      } catch (err) {
        if (!cancelled) {
          setDataError(
            err instanceof Error ? err.message : 'Unable to initialize your account profile.'
          );
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [authReady, user, refreshData]);

  async function handleSignIn() {
    setAuthError(null);
    setSigningIn(true);
    try {
      await signInWithGoogle();
      setPublicVerifierOpen(false);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to sign in with Google.';
      if (!msg.includes('popup-closed-by-user')) {
        setAuthError(msg);
      }
    } finally {
      setSigningIn(false);
    }
  }

  async function handleSignOut() {
    try {
      await signOutUser();
    } catch {
      // Ignore transient sign-out errors and reset local view state.
    } finally {
      setSelectedCredential(null);
      setActiveView('overview');
    }
  }

  function handleNavigate(view: AppView) {
    setActiveView(view);
    setMobileMenuOpen(false);
    if (view !== 'vault') {
      setSelectedCredential(null);
    }
  }

  function handleOpenInVerifier(cred: CredentialRecord) {
    setSelectedCredential(null);
    setVerifierId(cred.credentialId);
    setVerifierChainTxHash(cred.chainTxHash || null);
    setVerifierChainId(cred.chainId || null);
    setVerifierIpfsCid(cred.ipfsCid || null);
    setVerifierEnvelope(recordToEnvelope(cred));
    setActiveView('verify');
  }

  function handleInspectRevokedId(credentialId: string) {
    setVerifierEnvelope(null);
    setVerifierChainTxHash(null);
    setVerifierChainId(null);
    setVerifierIpfsCid(null);
    setVerifierId(credentialId);
    setActiveView('verify');
  }

  const anchoredCount = credentials.filter((c) => Boolean(c.chainTxHash)).length;
  const pinnedCount = credentials.filter((c) => Boolean(c.ipfsCid)).length;

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#F6F7F9] flex items-center justify-center">
        <div className="flex items-center gap-3 text-slate-600 text-sm">
          <SignetEmblem className="w-6 h-6 text-[#1D4ED8]" />
          <span>Loading Signet…</span>
        </div>
      </div>
    );
  }

  if (!user) {
    if (publicVerifierOpen) {
      return (
        <VerifyView
          standalone
          initialCredentialId={verifierId}
          onBack={() => {
            setPublicVerifierOpen(false);
            if (urlVerifyId) {
              window.history.replaceState({}, '', window.location.pathname);
              setVerifierId(null);
            }
          }}
        />
      );
    }

    return (
      <LandingPage
        onSignIn={handleSignIn}
        onOpenVerify={() => setPublicVerifierOpen(true)}
        signingIn={signingIn}
        authError={authError}
      />
    );
  }

  return (
    <div className="min-h-screen bg-[#F6F7F9] text-slate-900 flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 bg-white border-r border-slate-200 shrink-0 sticky top-0 h-screen">
        <div className="h-16 px-6 flex items-center gap-2.5 border-b border-slate-200">
          <SignetEmblem className="w-6 h-6 text-[#1D4ED8] shrink-0" />
          <span
            className="text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            Signet
          </span>
        </div>

        <nav className="flex-1 p-3 space-y-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNavigate(item.id)}
                className={`w-full flex items-center gap-3 px-3 py-2 text-sm font-medium rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                  active
                    ? 'bg-slate-100 text-slate-900'
                    : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                }`}
              >
                <Icon
                  className={`w-4 h-4 shrink-0 ${active ? 'text-[#1D4ED8]' : 'text-slate-400'}`}
                />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-200 space-y-3">
          {wallet ? (
            <button
              type="button"
              onClick={() => handleNavigate('network')}
              className="w-full text-left px-3 py-2 rounded-lg bg-slate-50 border border-slate-200 text-[11px] font-mono text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer"
            >
              <p className="font-sans font-medium text-slate-900 truncate">
                {wallet.networkKey
                  ? getNetworkConfig(wallet.chainId).shortName
                  : `Chain ${wallet.chainId}`}
              </p>
              <p className="truncate text-slate-500">
                {wallet.address.slice(0, 6)}…{wallet.address.slice(-4)} · {wallet.balancePol}{' '}
                {wallet.chainId === EVM_NETWORKS.sepolia.chainIdDecimal ? 'ETH' : 'POL'}
              </p>
            </button>
          ) : null}

          <div className="flex items-center gap-2.5 min-w-0">
            {user.photoURL ? (
              <img
                src={user.photoURL}
                alt={user.displayName || 'Account avatar'}
                referrerPolicy="no-referrer"
                className="w-8 h-8 rounded-full border border-slate-200 object-cover shrink-0"
              />
            ) : (
              <div className="w-8 h-8 rounded-full bg-slate-100 border border-slate-200 flex items-center justify-center text-xs font-semibold text-slate-700 shrink-0">
                {(user.displayName || user.email || 'U').slice(0, 1).toUpperCase()}
              </div>
            )}
            <div className="min-w-0">
              <p className="text-xs font-medium text-slate-900 truncate">
                {user.displayName || 'Account'}
              </p>
              <p className="text-[11px] text-slate-500 truncate">{user.email}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleSignOut}
            className="w-full flex items-center justify-center gap-2 px-3 py-1.5 text-xs font-medium text-slate-600 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 hover:text-slate-900 transition-colors cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            Sign Out
          </button>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-50 lg:hidden bg-slate-900/40"
          onClick={() => setMobileMenuOpen(false)}
        >
          <aside
            className="w-64 max-w-[85vw] h-full bg-white border-r border-slate-200 flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="h-16 px-5 flex items-center justify-between border-b border-slate-200">
              <div className="flex items-center gap-2.5">
                <SignetEmblem className="w-6 h-6 text-[#1D4ED8]" />
                <span
                  className="text-lg font-bold tracking-tight text-slate-900"
                  style={{ fontFamily: 'var(--font-display)' }}
                >
                  Signet
                </span>
              </div>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Close navigation menu"
                className="p-1.5 text-slate-500 hover:text-slate-900"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <nav className="flex-1 p-3 space-y-1">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = activeView === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleNavigate(item.id)}
                    className={`w-full flex items-center gap-3 px-3 py-2.5 text-sm font-medium rounded-lg whitespace-nowrap ${
                      active ? 'bg-slate-100 text-slate-900' : 'text-slate-600'
                    }`}
                  >
                    <Icon
                      className={`w-4 h-4 shrink-0 ${active ? 'text-[#1D4ED8]' : 'text-slate-400'}`}
                    />
                    {item.label}
                  </button>
                );
              })}
            </nav>

            <div className="p-4 border-t border-slate-200">
              <button
                type="button"
                onClick={handleSignOut}
                className="w-full flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg"
              >
                <LogOut className="w-3.5 h-3.5" />
                Sign Out
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Column */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-20 h-16 bg-[#F6F7F9]/90 backdrop-blur-md border-b border-slate-200/80 px-4 sm:px-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden p-2 -ml-2 text-slate-600 hover:text-slate-900 rounded-lg"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="text-slate-400 hidden sm:inline">Signet</span>
              <span className="text-slate-300 hidden sm:inline">/</span>
              <span className="font-medium text-slate-900 truncate">
                {VIEW_LABELS[activeView]}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => (wallet ? openAccountModal?.() : openConnectModal?.())}
              className="hidden sm:inline-flex items-center gap-2 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {wallet ? (
                <span className="font-mono tabular-nums">
                  {wallet.address.slice(0, 6)}…{wallet.address.slice(-4)}
                </span>
              ) : (
                'Connect Wallet'
              )}
            </button>

            <button
              type="button"
              onClick={() => handleNavigate(activeView === 'issue' ? 'vault' : 'issue')}
              className="px-3.5 py-2 text-xs font-medium text-white bg-[#1D4ED8] rounded-lg hover:bg-[#1E40AF] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {activeView === 'issue' ? 'View Vault' : 'Issue Credential'}
            </button>
          </div>
        </header>

        <main className="flex-1 max-w-[1200px] w-full mx-auto px-4 sm:px-8 py-8">
          {dataError ? (
            <div
              role="alert"
              className="mb-6 flex items-center justify-between gap-4 p-3.5 text-sm text-[#B91C1C] bg-red-50/70 border border-red-200 rounded-lg"
            >
              <span className="break-words">{dataError}</span>
              <button
                type="button"
                onClick={() => user && void refreshData(user.uid)}
                className="px-3 py-1 text-xs font-medium text-[#B91C1C] bg-white border border-red-200 rounded-md hover:bg-red-50 whitespace-nowrap shrink-0 cursor-pointer"
              >
                Retry
              </button>
            </div>
          ) : null}
          {activeView === 'overview' && (
            <OverviewView
              issuers={issuers}
              credentials={credentials}
              revocations={revocations}
              loading={loadingData}
              onNavigate={handleNavigate}
              onSelectCredential={(cred) => {
                setSelectedCredential(cred);
                setActiveView('vault');
              }}
            />
          )}

          {activeView === 'vault' && (
            <VaultView
              ownerId={user.uid}
              credentials={credentials}
              loading={loadingData}
              selected={selectedCredential}
              wallet={wallet}
              onSelect={setSelectedCredential}
              onOpenInVerifier={handleOpenInVerifier}
              onChanged={() => refreshData(user.uid)}
            />
          )}

          {activeView === 'issue' && (
            <IssueView
              ownerId={user.uid}
              issuers={issuers}
              onNavigate={handleNavigate}
              onIssued={async (cred) => {
                await refreshData(user.uid);
                setSelectedCredential(cred);
              }}
            />
          )}

          {activeView === 'issuers' && (
            <IssuersView
              ownerId={user.uid}
              issuers={issuers}
              loading={loadingData}
              onIssuersChanged={() => refreshData(user.uid)}
            />
          )}

          {activeView === 'verify' && (
            <VerifyView
              initialEnvelope={verifierEnvelope}
              initialCredentialId={verifierId}
              initialChainTxHash={verifierChainTxHash}
              initialChainId={verifierChainId}
              initialIpfsCid={verifierIpfsCid}
            />
          )}

          {activeView === 'network' && (
            <Web3NetworkView
              wallet={wallet}
              anchoredCount={anchoredCount}
              pinnedCount={pinnedCount}
            />
          )}

          {activeView === 'revocations' && (
            <RevocationsView
              revocations={revocations}
              loading={loadingData}
              onInspectId={handleInspectRevokedId}
            />
          )}
        </main>
      </div>
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <SignetApp />
    </ErrorBoundary>
  );
}
