import path from "node:path";
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Allow the sandbox preview origin to load Next.js dev assets and HMR.
  allowedDevOrigins: ["*.e2b.app"],
  turbopack: {
    // Keep Turbopack inside the downloaded project, not the Windows user profile.
    root: path.resolve(__dirname),
  },
};

export default nextConfig;
