import type { Metadata } from "next";
import { Bricolage_Grotesque, Geist, Geist_Mono } from "next/font/google";
import "./globals.css";

const bricolage = Bricolage_Grotesque({ subsets: ["latin"], weight: ["600", "700"], variable: "--font-bricolage" });
const geist = Geist({ subsets: ["latin"], weight: ["400", "500", "600", "700"], variable: "--font-geist" });
const geistMono = Geist_Mono({ subsets: ["latin"], weight: ["400", "500", "600"], variable: "--font-geist-mono" });

export const metadata: Metadata = {
  // Absolute base for Open Graph image URLs; set SITE_URL to the public address when deployed.
  metadataBase: new URL(process.env.SITE_URL ?? "http://localhost:3200"),
  title: { default: "HackOps", template: "%s · HackOps" },
  description: "Find hackathons, run each one as a project, and turn every entry into portfolio material.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${bricolage.variable} ${geist.variable} ${geistMono.variable}`}>
      <body data-app="hackops">{children}</body>
    </html>
  );
}
