import path from "node:path";
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  turbopack: {
    // Keep Turbopack inside the downloaded project, not the Windows user profile.
    root: path.resolve(__dirname),
  },
};

export default nextConfig;
