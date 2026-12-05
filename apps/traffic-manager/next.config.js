/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  transpilePackages: ['@vexorasuite/shared-types'],
  experimental: {
    optimizePackageImports: ['lucide-react', 'recharts'],
  },
  images: {
    domains: ['graph.facebook.com', 'platform-lookaside.fbsbx.com', 'scontent.xx.fbcdn.net', 'lh3.googleusercontent.com'],
  },
  async rewrites() {
    return [
      {
        source: '/api/traffic/:path*',
        destination: `${process.env.API_INTERNAL_URL || process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000'}/api/traffic/:path*`,
      },
      {
        source: '/api/instagram/:path*',
        destination: `${process.env.API_INTERNAL_URL || process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000'}/api/instagram/:path*`,
      },
    ];
  },
};

module.exports = nextConfig;