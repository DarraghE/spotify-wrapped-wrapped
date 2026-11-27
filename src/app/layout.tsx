import type { Metadata, Viewport } from "next";
import {
  Anton,
  Bricolage_Grotesque,
  DM_Mono,
  DM_Serif_Display,
  Fraunces,
  Instrument_Serif,
  Inter,
  Plus_Jakarta_Sans,
  Space_Grotesk,
  Space_Mono,
  Syne,
  Unbounded,
} from "next/font/google";
import "./globals.css";

const anton = Anton({ weight: "400", subsets: ["latin"], variable: "--f-anton" });
const fraunces = Fraunces({ subsets: ["latin"], variable: "--f-fraunces", axes: ["SOFT", "opsz"] });
const instrument = Instrument_Serif({ weight: "400", style: ["normal", "italic"], subsets: ["latin"], variable: "--f-instrument" });
const syne = Syne({ subsets: ["latin"], variable: "--f-syne" });
const unbounded = Unbounded({ subsets: ["latin"], variable: "--f-unbounded" });
const dmserif = DM_Serif_Display({ weight: "400", style: ["normal", "italic"], subsets: ["latin"], variable: "--f-dmserif" });
const spacemono = Space_Mono({ weight: ["400", "700"], subsets: ["latin"], variable: "--f-spacemono" });
const bricolage = Bricolage_Grotesque({ subsets: ["latin"], variable: "--f-bricolage" });
const inter = Inter({ subsets: ["latin"], variable: "--f-inter" });
const spacegrotesk = Space_Grotesk({ subsets: ["latin"], variable: "--f-spacegrotesk" });
const jakarta = Plus_Jakarta_Sans({ weight: ["500", "800"], style: ["normal", "italic"], subsets: ["latin"], variable: "--f-jakarta" });
const dmmono = DM_Mono({ weight: ["400", "500"], subsets: ["latin"], variable: "--f-dmmono" });

export const metadata: Metadata = {
  title: "Spotify Wrapped Wrapped — an unofficial gift shop for their taste",
  description:
    "You know what they listen to. Now know what to get them. An independent, unofficial hackathon project that turns musical taste into a personalised shop of real products, discovered live with Context.dev.",
};

export const viewport: Viewport = {
  themeColor: "#0d0a12",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  const fonts = [anton, fraunces, instrument, syne, unbounded, dmserif, spacemono, bricolage, inter, spacegrotesk, jakarta, dmmono]
    .map((f) => f.variable)
    .join(" ");
  return (
    <html lang="en" className={`${fonts} antialiased`}>
      <body>{children}</body>
    </html>
  );
}
