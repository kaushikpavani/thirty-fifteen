import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  transpilePackages: ['@pedalcrew/coach-core', '@pedalcrew/ai'],
  serverExternalPackages: ['@resvg/resvg-js'],
};

export default nextConfig;
