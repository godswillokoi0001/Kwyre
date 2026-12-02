import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Digital Product Suite",
  description:
    "Research real buyer pain points, write a fact-checked ebook, and export a magazine-grade PDF at $0 API cost.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-canvas font-sans text-ink antialiased">{children}</body>
    </html>
  );
}
