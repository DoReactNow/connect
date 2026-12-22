import type { Metadata } from "next";
import { Noto_Sans_Devanagari, Plus_Jakarta_Sans } from "next/font/google";
import Script from "next/script";
import "./globals.css";
import { themeBootScript } from "@/lib/theme";
import { appearanceForRequest } from "@/lib/appearance";
import { ErrorReporter } from "@/components/error-reporter";

const jakarta = Plus_Jakarta_Sans({ subsets: ["latin"], variable: "--font-jakarta" });
// Hindi (R2-11): Jakarta has no Devanagari letters. Not preloaded — the browser only fetches it when Devanagari text is on screen.
const deva = Noto_Sans_Devanagari({ subsets: ["devanagari"], variable: "--font-deva", preload: false });

export const metadata: Metadata = {
  title: "JD Connect",
  description: "Team chat and tasks for your company",
  appleWebApp: { capable: true, title: "JD Connect", statusBarStyle: "default" },
};

export const viewport = { themeColor: "#5B4FE9", colorScheme: "light" };

// Apply saved theme (light unless the person chose dark / follow the computer) and density before first paint (no flash).
const prefs = themeBootScript;

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  // Settings → Appearance (R2-10): density, text size and accent colour, saved on the account
  const ap = await appearanceForRequest();
  return (
    <html lang={ap.language} className={`${jakarta.variable} ${deva.variable}`} data-density={ap.density} data-text-size={ap.textSize} data-accent={ap.accent} suppressHydrationWarning>
      <body className="font-sans text-[14px] leading-5 antialiased">
        <Script id="connect-prefs" strategy="beforeInteractive">{prefs}</Script>
        <ErrorReporter release={process.env.APP_VERSION ?? "dev"} />
        {children}
      </body>
    </html>
  );
}
