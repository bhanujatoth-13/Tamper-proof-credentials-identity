'use client';

import { connectorsForWallets } from '@rainbow-me/rainbowkit';
import {
  braveWallet,
  coinbaseWallet,
  injectedWallet,
  metaMaskWallet,
  rabbyWallet,
  rainbowWallet,
  walletConnectWallet,
} from '@rainbow-me/rainbowkit/wallets';
import { createConfig, http } from 'wagmi';
import { polygonAmoy, sepolia } from 'wagmi/chains';
import { EVM_NETWORKS } from './polygon';

const rawWalletConnectProjectId =
  process.env.NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID?.trim() || '';
const walletConnectProjectId = /^[a-f0-9]{32}$/i.test(rawWalletConnectProjectId)
  ? rawWalletConnectProjectId
  : '';

export const isWalletConnectConfigured = Boolean(walletConnectProjectId);

const connectors = connectorsForWallets(
  walletConnectProjectId
    ? [
        {
          groupName: 'Recommended',
          wallets: [metaMaskWallet, coinbaseWallet, rabbyWallet, rainbowWallet, walletConnectWallet],
        },
        {
          groupName: 'Browser Wallets',
          wallets: [braveWallet, injectedWallet],
        },
      ]
    : [
        {
          groupName: 'Browser Wallets',
          wallets: [injectedWallet, coinbaseWallet, rabbyWallet, braveWallet],
        },
      ],
  {
    appName: 'Signet — Tamper-Proof Credentials',
    // Required by RainbowKit's type signature; WalletConnect connectors are only mounted when a real ID is set.
    projectId: walletConnectProjectId || 'signet-local-injected-mode',
  }
);

export const wagmiConfig = createConfig({
  chains: [polygonAmoy, sepolia],
  connectors,
  transports: {
    [polygonAmoy.id]: http(EVM_NETWORKS.amoy.rpcUrl),
    [sepolia.id]: http(EVM_NETWORKS.sepolia.rpcUrl),
  },
  ssr: true,
});
