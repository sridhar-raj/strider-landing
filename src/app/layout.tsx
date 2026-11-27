import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Strider S-04 · Walks the site. Draws the as-built.",
  description:
    "An eight-legged survey robot that walks every room overnight and leaves a measured drawing in your inbox by morning.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
