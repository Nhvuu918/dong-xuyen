import { createHash } from 'node:crypto';

// Freeze a public identifier at build time. Never include arbitrary environment values.
const source = process.env.VERCEL_GIT_COMMIT_SHA ?? process.env.DX_BUILD_COMMIT;
const build = source && /^[a-f0-9]{40}$/.test(source)
  ? createHash('sha256').update(source).digest('hex') : '';

const securityHeaders = [
  { key: 'X-DNS-Prefetch-Control', value: 'off' },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=(self), payment=()' },
  { key: 'Strict-Transport-Security', value: 'max-age=31536000; includeSubDomains' },
  { key: 'Cross-Origin-Opener-Policy', value: 'same-origin' },
  { key: 'X-Permitted-Cross-Domain-Policies', value: 'none' },
  { key: 'Content-Security-Policy-Report-Only', value: "default-src 'self'; base-uri 'self'; object-src 'none'; frame-ancestors 'none'; form-action 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https:; font-src 'self' data:; connect-src 'self' https: wss:; frame-src https://www.openstreetmap.org; worker-src 'self' blob:; manifest-src 'self'" },
];

const nextConfig = {
  env: { DX_RELEASE_BUILD: build },
  poweredByHeader: false,
  async headers() {
    const artwork = [{ key:'Cache-Control', value:'public, max-age=86400, stale-while-revalidate=604800' }];
    return [
      { source: '/:path*', headers: securityHeaders },
      { source: '/shop/:path*', headers: artwork },
      { source: '/fonts/dx-shop-han.woff2', headers: artwork },
      { source: '/world/:path*', headers: artwork },
      { source: '/fonts/dx-atlas-han.woff2', headers: artwork },
    ];
  },
};

export default nextConfig;
