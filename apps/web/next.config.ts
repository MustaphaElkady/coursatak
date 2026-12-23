import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  reactStrictMode: true,
  transpilePackages: [
    '@coursatak/shared-types',
    '@coursatak/api-contracts',
    '@coursatak/validation',
    '@coursatak/localization',
  ],
};

export default nextConfig;
