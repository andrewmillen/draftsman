import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // The route badge sits over the canvas's bottom-left corner (the scale bar). Build and
  // runtime errors still show without it.
  devIndicators: false,
};

export default nextConfig;
