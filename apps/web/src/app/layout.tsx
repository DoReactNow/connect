import type { Metadata } from "next";
import { Plus_Jakarta_Sans } from "next/font/google";
import Script from "next/script";
import "./globals.css";

const jakarta = Plus_Jakarta_Sans({ subsets: ["latin"], variable: "--font-jakarta" });

export const metadata: Metadata = {
  title: "Connect",
  description: "Team chat and tasks for your company",
  appleWebApp: { capable: true, title: "Connect", statusBarStyle: "default" },
};

export const viewport = { themeColor: "#5B4FE9" };

// Apply saved theme/density before first paint (no flash).
const prefs = `try{var t=localStorage.getItem("connect.theme");if(t)document.documentElement.dataset.theme=t;var d=localStorage.getItem("connect.density");if(d)document.documentElement.dataset.density=d}catch(e){}`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={jakarta.variable} suppressHydrationWarning>
      <body className="font-sans text-[14px] leading-5 antialiased">
        <Script id="connect-prefs" strategy="beforeInteractive">{prefs}</Script>
        {children}
      </body>
    </html>
  );
}
