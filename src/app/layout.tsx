import type { Metadata } from "next";
import type { ReactNode } from "react";
import { Hanken_Grotesk, JetBrains_Mono } from "next/font/google";
import "@/styles/globals.css";

// Not preloaded, because this layout also wraps the Saanjh page, which never uses it.
const sans = Hanken_Grotesk({ subsets: ["latin"], variable: "--font-suite-sans", preload: false });
const mono = JetBrains_Mono({ subsets: ["latin"], variable: "--font-suite-mono", preload: false });

export const metadata: Metadata = {
  title: { default: "Godown", template: "%s · Godown" },
  description: "Inventory and orders for companies that supply retail stores.",
  openGraph: { siteName: "Godown", type: "website", locale: "en_IN" },
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en-IN" className={`${sans.variable} ${mono.variable}`}>
      <body>{children}</body>
    </html>
  );
}
