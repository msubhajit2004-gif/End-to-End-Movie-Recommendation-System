import { withMicrofrontends } from '@vercel/microfrontends/next/config';

const FLASK_API_URL = process.env.FLASK_API_URL || 'http://127.0.0.1:5000';

/** @type {import('next').NextConfig} */
const nextConfig = {
  images: {
    unoptimized: true,
  },
  async rewrites() {
    return [
      {
        source: '/api/ml/:path*',
        destination: `${FLASK_API_URL}/api/:path*`,
      },
    ];
  },
};

export default withMicrofrontends(nextConfig);
