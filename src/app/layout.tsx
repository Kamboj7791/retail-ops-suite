import type { Metadata } from "next";
import type { ReactNode } from "react";
import { Hanken_Grotesk, JetBrains_Mono } from "next/font/google";
import "@/styles/globals.css";

const sans = Hanken_Grotesk({ subsets: ["latin"], variable: "--font-suite-sans" });
const mono = JetBrains_Mono({ subsets: ["latin"], variable: "--font-suite-mono", preload: false });

export const metadata: Metadata = {
  title: { default: "Godown", template: "%s · Godown" },
  description: "Inventory and orders for companies that supply retail stores.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en-IN" className={`${sans.variable} ${mono.variable}`}>
      <body>{children}</body>
    </html>
  );
}
