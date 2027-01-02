import type { Metadata, Viewport } from "next";
import { Plus_Jakarta_Sans, JetBrains_Mono } from "next/font/google";
import "./globals.css";

const plusJakarta = Plus_Jakarta_Sans({
  subsets: ["latin"],
  variable: "--font-plus-jakarta",
  weight: ["400", "500", "600", "700"],
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-jetbrains-mono",
  weight: ["400", "500", "600"],
});

export const metadata: Metadata = {
  metadataBase: new URL("https://faultline.fit"),
  title: "Fault Line — HYROX Race Prep",
  description:
    "Train every HYROX station against official standards. Catch penalty risks and shave race-day time.",
  openGraph: {
    title: "Fault Line — HYROX Race Prep",
    description:
      "Train every HYROX station against official standards. 1% better everyday.",
    url: "https://faultline.fit",
    siteName: "Fault Line",
    type: "website",
  },
  appleWebApp: {
    capable: true,
    title: "Fault Line",
    statusBarStyle: "default",
  },
};

export const viewport: Viewport = {
  themeColor: "#141413",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${plusJakarta.variable} ${jetbrainsMono.variable}`}
    >
      <body className="min-h-screen bg-[#f7f7f4] font-sans text-[#141413] selection:bg-[#141413] selection:text-white">
        {children}
      </body>
    </html>
  );
}
