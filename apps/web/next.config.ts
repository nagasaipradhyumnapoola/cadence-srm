import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  transpilePackages: ["@cadence/shared"],
  images: {
    unoptimized: true,
  },
  headers: async () => [
    {
      source: "/files/:name*",
      headers: [
        { key: "Content-Disposition", value: "attachment" },
        { key: "X-Content-Type-Options", value: "nosniff" },
      ],
    },
    {
      source: "/api/v1/:path*",
      headers: [
        { key: "Access-Control-Allow-Origin", value: "*" },
        { key: "Access-Control-Allow-Methods", value: "GET,POST,PATCH,DELETE,OPTIONS" },
        { key: "Access-Control-Allow-Headers", value: "Content-Type, Authorization, X-Cron-Secret" },
      ],
    },
  ],
};

export default nextConfig;
