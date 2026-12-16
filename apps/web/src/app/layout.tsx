import type { Metadata, Viewport } from "next";
import { getLocale } from "@/lib/i18n";
import "./globals.css";
import "./workspace.css";

export const metadata: Metadata = {
  icons: { icon: "/brand/qualichain-logo.png" },
  title: {
    default: "QualiChain",
    template: "%s · QualiChain",
  },
  description: "Quality Core Tools platform — APQP, FMEA, control plan, MSA, SPC, PPAP.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#0b1b2b",
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const locale = await getLocale();
  return (
    <html lang={locale} dir="ltr">
      <body>{children}</body>
    </html>
  );
}
