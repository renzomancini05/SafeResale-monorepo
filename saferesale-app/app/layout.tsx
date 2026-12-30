import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import { SessioneUtente } from "./account/sessione";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "SafeResale",
  description: "Consulta i certificati digitali dei tuoi beni.",
  appleWebApp: {
    capable: true,
    title: "SafeResale",
    statusBarStyle: "default",
  },
};

export const viewport: Viewport = {
  themeColor: "#23262f",
  viewportFit: "cover",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="it"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">
        <SessioneUtente>{children}</SessioneUtente>
      </body>
    </html>
  );
}
