import type { Metadata } from "next";
import { Geist_Mono, Plus_Jakarta_Sans } from "next/font/google";
import localFont from "next/font/local";
import "./globals.css";

// A friendly, rounded sans for the interface; the drawing itself is hand-lettered.
const uiSans = Plus_Jakarta_Sans({
  variable: "--font-ui-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

// Architectural hand lettering for everything drawn on the plan, and the wordmark.
const lettering = localFont({
  src: "./fonts/Arqui.otf",
  variable: "--font-lettering",
  weight: "400",
  display: "swap",
});

// No title here: the home page sets its own, and the editor titles the tab with the plan's name.
export const metadata: Metadata = {
  description: "Draw real-world-scale floor plans in the browser.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${uiSans.variable} ${geistMono.variable} ${lettering.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
