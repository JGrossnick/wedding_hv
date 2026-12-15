import type { NextConfig } from "next";
import { securityHeaders } from "./src/lib/security-headers";

const nextConfig: NextConfig = {
  // Nur für parallele lokale Testläufe (E2E/Lasttest) ein eigenes Build-Verzeichnis; Standard `.next`.
  ...(process.env.NEXT_DIST_DIR ? { distDir: process.env.NEXT_DIST_DIR } : {}),
  cacheComponents: true,
  partialPrefetching: true,
  poweredByHeader: false,
  experimental: {
    serverActions: {
      // Fotos werden im Browser auf ≤ 2048 px verkleinert (meist < 1,5 MB). 4 MB liegt unter dem
      // Request-Limit der Vercel-Functions (4,5 MB); der Server prüft zusätzlich selbst.
      bodySizeLimit: "4mb",
    },
  },
  serverExternalPackages: ["@libsql/client", "sharp", "heic-decode", "libheif-js"],
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders() }];
  },
};

export default nextConfig;
