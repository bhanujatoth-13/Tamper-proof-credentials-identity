import type { Metadata } from 'next';
import { DM_Sans, IBM_Plex_Mono, Plus_Jakarta_Sans } from 'next/font/google';
import './globals.css';
import { Web3Providers } from '../components/Web3Providers';

const plusJakartaSans = Plus_Jakarta_Sans({
  subsets: ['latin'],
  weight: ['500', '600', '700'],
  variable: '--font-plus-jakarta-sans',
  display: 'swap',
});

const dmSans = DM_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600'],
  variable: '--font-dm-sans',
  display: 'swap',
});

const ibmPlexMono = IBM_Plex_Mono({
  subsets: ['latin'],
  weight: ['400', '500', '600'],
  variable: '--font-ibm-plex-mono',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'Signet — Tamper-Proof Credentials & Identity',
  description:
    'Issue, hold, revoke, and cryptographically verify tamper-proof digital credentials backed by ECDSA P-256 keys, Polygon Amoy Testnet, and IPFS (Pinata).',
  openGraph: {
    title: 'Signet — Tamper-Proof Credentials & Identity',
    description:
      'Issue, hold, revoke, and cryptographically verify tamper-proof digital credentials backed by ECDSA P-256 keys, Polygon Amoy Testnet, and IPFS (Pinata).',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Signet — Tamper-Proof Credentials & Identity',
    description:
      'Issue, hold, revoke, and cryptographically verify tamper-proof digital credentials backed by ECDSA P-256 keys, Polygon Amoy Testnet, and IPFS (Pinata).',
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${plusJakartaSans.variable} ${dmSans.variable} ${ibmPlexMono.variable}`}
    >
      <body className="bg-[#F6F7F9] text-[#0F172A] antialiased selection:bg-[#1D4ED8]/15 selection:text-[#1D4ED8]">
        <Web3Providers>{children}</Web3Providers>
      </body>
    </html>
  );
}
