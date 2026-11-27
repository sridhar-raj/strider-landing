import { Geist_Mono, Silkscreen } from "next/font/google";

// Switzer comes from Fontshare (linked in src/app/layout.tsx); this class sets its variable on the page.
export const switzer = { variable: "sl-font-switzer" };

// Geist Mono (OFL) for every figure.
export const geistMono = Geist_Mono({
  weight: ["400", "500"],
  subsets: ["latin"],
  variable: "--font-geist-mono",
  display: "block",
});

// Silkscreen (OFL), a pixel face, for the giant lettering behind the robot.
export const silkscreen = Silkscreen({
  weight: "400",
  subsets: ["latin"],
  variable: "--font-pixel",
  display: "block",
});
