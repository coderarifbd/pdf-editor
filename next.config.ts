import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  serverExternalPackages: ["puppeteer", "pdf-lib", "handlebars"],
  outputFileTracingIncludes: {
    "/api/pdf-words": ["./scripts/extract-pdf-words.py"],
    "/api/pdf-export": ["./scripts/export-pdf-edits.py"],
    "/api/render": ["./templates/**", "./public/assets/**", "./public/fonts/**"],
    "/api/preview": ["./templates/**", "./public/assets/**", "./public/fonts/**"],
  },
  outputFileTracingExcludes: {
    "*": ["./fixtures/**", "./output/**", "./tests/**", "./test-results/**", "./playwright-report/**"],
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
