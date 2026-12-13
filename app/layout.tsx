import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "WalletX Sentinel v2 — Wallet Security Demo",
  description:
    "Three-panel wallet security demo: safe customer wallet, attacker console, and a live rule-based detection console.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
