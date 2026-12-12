import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "WA Multi Account Manager",
  description: "ניהול מרכזי לחשבונות WhatsApp Business",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="he" dir="rtl"><body>{children}</body></html>;
}
