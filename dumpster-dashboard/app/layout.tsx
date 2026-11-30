import "./globals.css";
import type { Metadata, Viewport } from "next";
import { Inter } from "next/font/google";
import { getSession } from "@/lib/auth";
import AppShell from "./AppShell";
import { PREFS_INIT_SCRIPT } from "./theme";

const inter = Inter({ subsets: ["latin"], display: "swap", variable: "--font-sans" });

export const metadata: Metadata = {
  title: { default: "Campus Waste Dashboard", template: "%s · Campus Waste Dashboard" },
  description: "Sac State campus waste and recycling pickups: bin fullness, routes, contamination, tasks and hauling costs.",
  applicationName: "Campus Waste Dashboard",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  colorScheme: "dark light",
  themeColor: [
    { media: "(prefers-color-scheme: dark)", color: "#15121f" },
    { media: "(prefers-color-scheme: light)", color: "#f4f3f8" },
  ],
};

// data-theme may be changed by the inline script before React hydrates.
export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const session = await getSession();
  return (
    <html lang="en" data-theme="dark" className={inter.variable} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: PREFS_INIT_SCRIPT }} />
      </head>
      <body>
        <AppShell loggedIn={!!session} role={session?.role ?? null} userName={session ? session.name ?? session.username : null}>{children}</AppShell>
      </body>
    </html>
  );
}
