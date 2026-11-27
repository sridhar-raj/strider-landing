import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // StrictMode double-mounts effects in dev; the WebGL stage would be torn down and rebuilt.
  reactStrictMode: false,
};

export default nextConfig;
