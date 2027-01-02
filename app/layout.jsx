import "./globals.css";
import ClientLayout from "./ClientLayout";

const title = "Orbinest° | 360° room tours";
const description = "Orbinest turns finished rooms into 360° tours, with every material named. Made for interior designers and builders.";
const host = process.env.NEXT_PUBLIC_SITE_URL || (process.env.VERCEL_PROJECT_PRODUCTION_URL && `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`) || "http://localhost:3000";
const picture = { url: "/og-image.png", width: 1200, height: 630, alt: "Orbinest°" };

export const metadata = {
  metadataBase: new URL(host),
  title,
  description,
  icons: { icon: [{ url: "/favicon.ico", sizes: "48x48" }, { url: "/icon.svg", type: "image/svg+xml" }], apple: "/apple-touch-icon.png" },
  openGraph: { type: "website", siteName: "Orbinest°", title, description, images: [picture] },
  twitter: { card: "summary_large_image", title, description, images: [picture] },
};

export const viewport = { width: "device-width", initialScale: 1, viewportFit: "cover", themeColor: "#09090B" };

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <head>
        <link rel="preload" href="/fonts/inter-latin-wght-normal.woff2" as="font" type="font/woff2" crossOrigin="anonymous" />
      </head>
      <body className="antialiased">
        <ClientLayout>{children}</ClientLayout>
      </body>
    </html>
  );
}
