import type { Metadata } from "next";
import { IBM_Plex_Sans, JetBrains_Mono } from "next/font/google";
import "./globals.css";

const ibmPlexSans = IBM_Plex_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-sans",
  display: "swap",
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  variable: "--font-mono",
  display: "swap",
});

export const metadata: Metadata = {
  title: "EvalForge — Fault Injection & Pipeline Evaluation Studio",
  description:
    "Deterministic fault-injection, OpenRouter model comparison, side-by-side diff inspection, and Pareto benchmarking studio.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={`${ibmPlexSans.variable} ${jetbrainsMono.variable}`}>
      <body className="min-h-screen bg-[#F5F1EB] font-sans text-[#1C1917] antialiased selection:bg-[#1E4D3B]/15 selection:text-[#1C1917]">
        {children}
      </body>
    </html>
  );
}
