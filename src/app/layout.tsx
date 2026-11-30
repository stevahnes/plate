import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { cookies } from "next/headers";
import "./globals.css";
import { AppShell } from "@/components/app-shell";
import { ThemeProvider } from "@/components/theme-provider";
import { AUTH_COOKIE, getSessionRole } from "@/lib/auth";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
  display: "swap",
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
  display: "swap",
});

export const metadata: Metadata = {
  applicationName: "Plate",
  title: "Plate — AI Meal Tracker",
  description:
    "Snap a photo, let AI estimate the macros. Frictionless meal logging backed by Google Sheets.",
  appleWebApp: {
    capable: true,
    title: "Plate",
    statusBarStyle: "default",
  },
};

export const viewport: Viewport = {
  // Follows the OS scheme for the browser/PWA status-bar tint.
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#10b981" },
    { media: "(prefers-color-scheme: dark)", color: "#0c1512" },
  ],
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
    <html
      lang="en"
      suppressHydrationWarning
      className={`${geistSans.variable} ${geistMono.variable} h-full`}
    >
      <body className="min-h-full">
        <ThemeProvider
          attribute="class"
          defaultTheme="system"
          enableSystem
          disableTransitionOnChange
        >
          <AppShell isEditor={isEditor}>{children}</AppShell>
        </ThemeProvider>
      </body>
    </html>
  );
}
