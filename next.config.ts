import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  // Embedded Postgres ships WASM files it loads from its own folder.
  serverExternalPackages: ["@electric-sql/pglite"],
  experimental: {
    // Reference clips go up to 100 MB; the default cuts bodies off at 10 MB.
    // proxy.ts holds every other route to 1 MB.
    proxyClientMaxBodySize: "101mb",
  },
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
