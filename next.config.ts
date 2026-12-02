import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  webpack: (config, { dev }) => {
    if (dev) {
      // The local workspace store lives in .data/store.json. Without this,
      // every key save triggers a Fast Refresh that briefly detaches React
      // handlers, making the settings page feel unclickable.
      const ignored = config.watchOptions?.ignored;
      const existing = (Array.isArray(ignored) ? ignored : ignored ? [ignored] : []).filter(
        (entry): entry is string => typeof entry === "string" && entry.length > 0,
      );
      config.watchOptions = {
        ...config.watchOptions,
        ignored: [...existing, "**/.data/**"],
      };
    }
    return config;
  },
};

export default nextConfig;
