import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { cookies } from "next/headers";
import "./globals.css";
import { AppShell } from "@/components/app-shell";
import { AUTH_COOKIE, getSessionRole } from "@/lib/auth";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Plate — AI Meal Tracker",
  description:
    "Snap a photo, let AI estimate the macros. Frictionless meal logging backed by Google Sheets.",
};

export const viewport: Viewport = {
  themeColor: "#16a34a",
  width: "device-width",
  initialScale: 1,
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const store = await cookies();
  const role = await getSessionRole(store.get(AUTH_COOKIE)?.value);
  // null role means no passcode is configured → open access → treat as editor
  const isEditor = role === null || role === "edit";

  return (
    <html lang="en" className={`${geistSans.variable} ${geistMono.variable} h-full`}>
      <body className="min-h-full">
        <AppShell isEditor={isEditor}>{children}</AppShell>
      </body>
    </html>
  );
}
