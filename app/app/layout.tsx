import "./globals.css";
import type { ReactNode } from "react";
export const metadata = { title: "TableTap — Ember & Oak", description: "QR table ordering" };
export default function RootLayout({ children }: { children: ReactNode }) {
  return (<html lang="en"><body>{children}</body></html>);
}
