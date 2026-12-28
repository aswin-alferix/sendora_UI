import type { NextConfig } from "next";

// BACKEND_URL is what .env sets; NEXT_BACKEND_URL kept for older setups. The API listens on 8080.
const backendUrl = (process.env.BACKEND_URL ?? process.env.NEXT_BACKEND_URL ?? "http://localhost:8080").replace(/\/$/, "");
console.log(backendUrl)
const nextConfig: NextConfig = {
  // Microsoft sign-in runs in the browser, which only sees NEXT_PUBLIC_* variables.
  // Accept either name in .env (NEXT_PUBLIC_MSAL_* or NEXT_MSAL_*) and pass it on.
  env: {
    NEXT_PUBLIC_MSAL_CLIENT_ID: process.env.NEXT_PUBLIC_MSAL_CLIENT_ID || process.env.NEXT_MSAL_CLIENT_ID || "",
    NEXT_PUBLIC_MSAL_TENANT_ID: process.env.NEXT_PUBLIC_MSAL_TENANT_ID || process.env.NEXT_MSAL_TENANT_ID || "",
    NEXT_PUBLIC_MSAL_REDIRECT_URI: process.env.NEXT_PUBLIC_MSAL_REDIRECT_URI || process.env.NEXT_MSAL_REDIRECT_URI || "",
  },
  async rewrites() {
    return {
      // Every /api/* request goes to the NestJS API (sendors_API) on the same
      // origin, so its httpOnly auth cookies stay first-party. `beforeFiles`
      // runs before Next.js routes, so the old src/app/api handlers can never
      // shadow the backend, even if their files are still on disk.
      beforeFiles: [{ source: "/api/:path*", destination: `${backendUrl}/api/:path*` }],
    };
  },
};

export default nextConfig;
