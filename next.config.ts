import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Keep video uploads and SDK calls working smoothly in dev and Node runtime
  images: {
    unoptimized: true,
  },
  experimental: {
    serverActions: {
      bodySizeLimit: "60mb",
    },
  },
};

export default nextConfig;
