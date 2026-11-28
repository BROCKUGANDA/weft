/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // The @weft/* packages ship TypeScript source directly (see their package.json
  // "main"/"exports"). Next.js must transpile them.
  transpilePackages: [
    '@weft/api-contracts',
    '@weft/design-tokens',
    '@weft/event-protocol',
    '@weft/glyph-assets',
    '@weft/shared-types',
    '@weft/validation-schemas',
  ],
  eslint: {
    // Lint runs separately in CI; do not block production builds on it here.
    ignoreDuringBuilds: true,
  },
};

export default nextConfig;
