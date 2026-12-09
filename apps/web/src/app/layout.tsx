import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { Analytics } from "@vercel/analytics/next";

import { ServiceWorkerRegistration } from "./_pwa/service-worker-registration";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  // Link previews (KakaoTalk, Facebook, X) show app/opengraph-image.png, the BK
  // logo on navy, on every page. Without it KakaoTalk picked a racing picture
  // from the lobby. The base makes the image URL absolute, as previews need.
  metadataBase: new URL("https://bk-games-web.vercel.app"),
  title: "BK Games",
  description:
    "Free-points horse racing, underground fight nights, BMX racing, and snowboard slalom",
  applicationName: "BK Games",
  openGraph: {
    type: "website",
    siteName: "BK Games",
    locale: "ko_KR",
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "BK Games",
  },
};

export const viewport: Viewport = {
  themeColor: "#0b3b73",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="ko"
      suppressHydrationWarning
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="flex min-h-full flex-col">
        {children}
        <Analytics />
        <ServiceWorkerRegistration />
      </body>
    </html>
  );
}
