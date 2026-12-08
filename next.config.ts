import type { NextConfig } from "next";

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const wallPhotoPattern = supabaseUrl && /^https?:\/\//i.test(supabaseUrl) && URL.canParse(supabaseUrl)
  ? new URL("/storage/v1/object/public/wall-photos/*", supabaseUrl)
  : null;

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  images: {
    remotePatterns: wallPhotoPattern && !wallPhotoPattern.hostname.includes("*") ? [wallPhotoPattern] : [],
    maximumRedirects: 0,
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
