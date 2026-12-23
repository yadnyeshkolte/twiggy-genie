import type { Metadata, Viewport } from "next";
import { Anek_Latin, Figtree, Yatra_One } from "next/font/google";
import { SITE_URL } from "@/lib/site";
import "./globals.css";

const figtree = Figtree({ variable: "--font-figtree", subsets: ["latin"] });
const yatra = Yatra_One({ variable: "--font-yatra", subsets: ["latin"], weight: "400" });
// Variable width axis: bills and the tool trail use it narrowed, like receipt print.
const anek = Anek_Latin({ variable: "--font-anek", subsets: ["latin"], axes: ["wdth"] });

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: { default: "Twiggy Genie: order food in plain words", template: "%s · Twiggy Genie" },
  description: "Tell Genie what you feel like eating. It picks dishes that fit your diet and allergies, shows you the bill, and orders only when you say yes. Works in Claude, Cursor and any MCP client too.",
};

// viewportFit "cover" exposes env(safe-area-inset-*) so bottom bars can clear the iPhone home indicator.
export const viewport: Viewport = { themeColor: "#7a1f4c", viewportFit: "cover" };

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${figtree.variable} ${yatra.variable} ${anek.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col">{children}</body>
    </html>
  );
}
