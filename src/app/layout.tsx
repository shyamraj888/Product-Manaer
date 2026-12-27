import type { Metadata, Viewport } from "next";
import { Oswald } from "next/font/google";
import "./globals.css";

const oswald = Oswald({
  subsets: ["latin"],
  weight: ["300", "400", "500"],
  variable: "--font-oswald"
});

export const viewport: Viewport = {
  themeColor: "#14171d"
};

export const metadata: Metadata = {
  title: "ProductGet — Inventory",
  description: "Full-stack ProductGet inventory & stock control"
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={oswald.variable}>
      <body className="font-oswald tracking-wide">
        <div className="motion-bg">
          <div className="orb orb-1" />
          <div className="orb orb-2" />
          <div className="orb orb-3" />
          <div className="sweep-line" />
        </div>
        <div className="geo-ring geo-ring-1" />
        <div className="geo-ring geo-ring-2" />
        <div className="geo-ring geo-ring-3" />
        <div className="relative z-10">{children}</div>
      </body>
    </html>
  );
}
