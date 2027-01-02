import "./globals.css";
import ClientLayout from "./ClientLayout";

export const metadata = {
  title: "Orbinest° | 360° room tours",
  description: "Orbinest turns finished rooms into 360° tours, with every material named. Made for interior designers and builders.",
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
