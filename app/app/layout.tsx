import "./globals.css";
import type { ReactNode } from "react";
import type { Viewport } from "next";
import { Toaster } from "@/components/ui/sonner";
export const metadata = {
  title: { default: "TableTap — order from local restaurants", template: "%s · TableTap" },
  description: "Table QR ordering, website ordering and delivery for local restaurants.",
};
export const viewport: Viewport = { viewportFit: "cover", themeColor: "#faf8f5" };
export default function RootLayout({ children }: { children: ReactNode }) {
  return (<html lang="en"><body>{children}<Toaster /></body></html>);
}
