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
  return (
    <html lang="en"><body>{children}<Toaster />
      {/* Umami analytics — ONE website entry for the whole platform;
          Umami records the hostname per session, so tenant hosts stay
          separable in reports. Same self-hosted instance as the other
          products. */}
      <script defer src="https://onwheelsstats.duckdns.org/script.js" data-website-id="c74762fb-b771-449d-90cb-c3ed971061b9" />
    </body></html>
  );
}
