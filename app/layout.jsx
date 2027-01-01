import "./globals.css";
import ClientLayout from "./ClientLayout";

export const metadata = {
  title: "Orbinest° — 360° Virtual Tour Engine",
  description: "Experience premium virtual tours powered by Orbinest°.",
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body className="antialiased">
        <ClientLayout>{children}</ClientLayout>
      </body>
    </html>
  );
}
