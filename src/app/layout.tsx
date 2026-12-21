import type { Metadata } from "next";
import { Figtree, Yatra_One } from "next/font/google";
import "./globals.css";

const figtree = Figtree({ variable: "--font-figtree", subsets: ["latin"] });
const yatra = Yatra_One({ variable: "--font-yatra", subsets: ["latin"], weight: "400" });

export const metadata: Metadata = {
  title: "Twiggy Genie",
  description: "Order food from Twiggy in plain words, here or from any MCP-capable AI assistant.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${figtree.variable} ${yatra.variable} h-full antialiased`}>
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
