import type { NextConfig } from 'next';

const config: NextConfig = {
  reactStrictMode: true,
  transpilePackages: ['@medtour/api-client', '@medtour/shared', '@medtour/ui-tokens'],
  async rewrites() {
    // Same-origin API in dev/prod (avoids CORS); override NEXT_PUBLIC_API_URL to call the API directly.
    return [{ source: '/v1/:path*', destination: `${process.env.API_ORIGIN ?? 'http://localhost:4000'}/v1/:path*` }];
  },
  async redirects() {
    // Older notification deep links.
    return [
      { source: '/app/insurer/:path*', destination: '/app/partner', permanent: false },
      { source: '/app/bank/:path*', destination: '/app/partner', permanent: false },
      { source: '/app/affiliate/commissions', destination: '/app/affiliate/wallet', permanent: false },
    ];
  },
};
export default config;
