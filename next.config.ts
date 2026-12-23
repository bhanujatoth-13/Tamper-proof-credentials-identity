import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  images: {
    unoptimized: true,
  },
  allowedDevOrigins: [
    'ais-dev-knipbeslwteo7tnz7z7u65-630452057885.asia-east1.run.app',
    'ais-pre-knipbeslwteo7tnz7z7u65-630452057885.asia-east1.run.app',
    '*.run.app',
  ],
};

export default nextConfig;
