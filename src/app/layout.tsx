import type { Metadata, Viewport } from "next";
import { DM_Mono, Plus_Jakarta_Sans } from "next/font/google";
import "./globals.css";

const jakarta = Plus_Jakarta_Sans({ weight: ["500", "700", "800"], style: ["normal", "italic"], subsets: ["latin"], variable: "--f-jakarta" });
const mono = DM_Mono({ weight: ["400", "500"], subsets: ["latin"], variable: "--f-mono" });

export const metadata: Metadata = {
  title: "Spotify Wrapped Wrapped — turn their playlist into the perfect gift",
  description:
    "Paste a Spotify playlist someone loves. We read the music and find real, in-stock gifts from independent shops that fit it. Independent project, not affiliated with Spotify.",
};

export const viewport: Viewport = {
  themeColor: "#0a0b08",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${jakarta.variable} ${mono.variable}`}>
      <body>{children}</body>
    </html>
  );
}
