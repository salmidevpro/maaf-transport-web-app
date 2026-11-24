import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  allowedDevOrigins: ["10.87.202.23", "*.trycloudflare.com"],
  async redirects() {
    return [{ source: "/how-it-works", destination: "/security", permanent: true }];
  },
};

export default nextConfig;
