import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  serverExternalPackages: ["puppeteer", "pdf-lib", "@pdf-lib/fontkit", "pdfjs-dist", "handlebars"],
  outputFileTracingIncludes: {
    "/api/pdf-words": ["./scripts/extract-pdf-words.py", "./node_modules/pdfjs-dist/legacy/build/**"],
    "/api/pdf-export": ["./scripts/export-pdf-edits.py", "./node_modules/pdfjs-dist/legacy/build/**"],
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
