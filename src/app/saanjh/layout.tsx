import { Anek_Latin, Gotu } from "next/font/google";
import localFont from "next/font/local";
import type { ReactNode } from "react";

// In a layout and not in the page, so that the front page can show the lamp without loading these.
const display = Gotu({ weight: "400", subsets: ["latin"], variable: "--font-saanjh-display" });
const text = Anek_Latin({ subsets: ["latin"], variable: "--font-saanjh-text" });
// The same typeface as the headings with only the letters of साँझ: 4 KB, where all of Devanagari takes 69 KB.
const hindi = localFont({ src: "./fonts/gotu-saanjh.woff2", variable: "--font-saanjh-hindi", adjustFontFallback: false });

export default function SaanjhLayout({ children }: { children: ReactNode }) {
  return <div className={`${display.variable} ${text.variable} ${hindi.variable}`}>{children}</div>;
}
