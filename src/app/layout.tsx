import type { Metadata, Viewport } from "next";
import { cookies } from "next/headers";
import "./globals.css";
import { HydrationMarker } from "@/components/hydration-marker";
import { THEME_COOKIE, parseTheme } from "@/lib/theme";

export const metadata: Metadata = {
  title: { default: "NOLHAN OS", template: "%s · NOLHAN OS" },
  description: "Système de pilotage — business, contenu, clients.",
  robots: { index: false, follow: false },
  icons: { icon: "/icon.svg" },
};

export const viewport: Viewport = { themeColor: "#f6ede7", width: "device-width", initialScale: 1 };

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const theme = parseTheme((await cookies()).get(THEME_COOKIE)?.value);
  return (
    <html lang="fr" data-theme={theme}>
      <body className="min-h-dvh font-sans">
        <HydrationMarker />
        {children}
      </body>
    </html>
  );
}
