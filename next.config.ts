import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // StrictMode double-mounts effects in dev; WebGL components that call loseContext() on
  // cleanup then get a dead context on remount and render their fallback.
  reactStrictMode: false,
  // Keep the Next dev badge off the page.
  devIndicators: false,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
