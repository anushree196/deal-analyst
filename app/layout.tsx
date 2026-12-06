import type { Metadata } from "next";
import { Geist, Geist_Mono, Source_Serif_4 } from "next/font/google";
import { SiteHeader } from "@/components/site-header";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

// Memo text reads like a written memo, not a UI.
const memoSerif = Source_Serif_4({
  variable: "--font-serif-memo",
  subsets: ["latin"],
  style: ["normal", "italic"],
});

export const metadata: Metadata = {
  title: "Deal Analyst · first-pass startup analysis, every claim checked",
  description: "Your fund's first-pass analyst: reads the deck, checks every claim, scores against your thesis and writes a memo where every sentence is cited.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className={`${geistSans.variable} ${geistMono.variable} ${memoSerif.variable} min-h-dvh antialiased`}>
        <SiteHeader />
        {children}
      </body>
    </html>
  );
}
