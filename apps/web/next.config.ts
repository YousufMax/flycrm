import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  reactStrictMode: true,
  transpilePackages: ['@fly-foreign/shared'],
  images: {
    unoptimized: true,
  },
};

export default nextConfig;
