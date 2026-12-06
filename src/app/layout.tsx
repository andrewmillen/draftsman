import type { Metadata } from "next";
import { Architects_Daughter, Geist_Mono, Plus_Jakarta_Sans } from "next/font/google";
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

// Architectural hand lettering for everything drawn on the plan.
const architectsDaughter = Architects_Daughter({
  variable: "--font-architects",
  weight: "400",
  subsets: ["latin"],
});

// No title here: the home page sets its own, and the editor titles the tab with the plan's name.
export const metadata: Metadata = {
  description: "Draw real-world-scale floor plans in the browser.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${uiSans.variable} ${geistMono.variable} ${architectsDaughter.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
