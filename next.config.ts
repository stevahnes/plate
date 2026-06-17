import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  experimental: {
    // Meal photos are sent to a Server Action as base64. With higher-resolution
    // images (for legible labels) and up to 5 photos, the payload exceeds the
    // 1 MB default, so raise the cap to comfortably fit a full batch.
    serverActions: {
      bodySizeLimit: "10mb",
    },
  },
};

export default nextConfig;
