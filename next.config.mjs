// Finished panoramas come from the Supabase project in .env.local.
const files = new URL(process.env.NEXT_PUBLIC_SUPABASE_URL || "https://ioiqqjzulanphfmsbqel.supabase.co");

/** @type {import('next').NextConfig} */
const nextConfig = {
  async redirects() {
    return [{ source: "/login", destination: "/admin/login", permanent: false }];
  },
  // Enable Next.js Image optimization for panorama thumbnails and showcase images.
  // This reduces payload size via automatic WebP/AVIF conversion and responsive
  // srcset generation, improving LCP on the public showcase pages.
  images: {
    formats: ["image/avif", "image/webp"],
    remotePatterns: [
      {
        protocol: files.protocol.replace(":", ""),
        hostname: files.hostname,
        port: files.port,
        pathname: "/storage/v1/object/public/panoramas/**",
      },
    ],
  },
  // Allows testing on mobile devices over local WiFi network without HMR warnings
  allowedDevOrigins: [
    "192.168.29.165",
    "192.168.29.165:3001",
    "192.168.29.165:3000",
    "localhost",
    "localhost:3001",
    "localhost:3000",
    "127.0.0.1",
    "127.0.0.1:3001",
    "127.0.0.1:3000",
    "*.loca.lt",
    "*.local"
  ],
};

export default nextConfig;
