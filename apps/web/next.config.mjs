import createNextIntlPlugin from 'next-intl/plugin';

const withNextIntl = createNextIntlPlugin('./src/i18n/request.ts');

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // Media and PDFs come from pre-signed S3/MinIO URLs; we render them with plain <img>/<video>.
  images: { unoptimized: true },
};

export default withNextIntl(nextConfig);
