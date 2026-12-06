import "./globals.css";
import type { ReactNode } from "react";
import type { Viewport } from "next";
export const metadata = { title: "TableTap — Ember & Oak", description: "QR table ordering" };
export const viewport: Viewport = { viewportFit: "cover", themeColor: "#faf8f5" };
export default function RootLayout({ children }: { children: ReactNode }) {
  return (<html lang="en"><body>{children}</body></html>);
}
