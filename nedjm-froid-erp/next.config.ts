import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  poweredByHeader: false,
  allowedDevOrigins: ["127.0.0.1"],
  // Caisse JPEG + banque (refs Storage courtes). Marge pour payloads divers.
  experimental: {
    serverActions: {
      bodySizeLimit: "12mb",
    },
    // A module the user already opened, or pointed at, stays ready so the next click does not wait.
    staleTimes: {
      dynamic: 60,
      static: 180,
    },
  },
  outputFileTracingIncludes: {
    "/rh/**": ["./node_modules/@sparticuz/chromium/bin/**/*"],
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Frame-Options", value: "DENY" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          {
            key: "Permissions-Policy",
            value: "camera=(), microphone=(), geolocation=()",
          },
        ],
      },
    ];
  },
};

export default nextConfig;
