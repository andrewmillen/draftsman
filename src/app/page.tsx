import type { Metadata } from "next";
import Home from "@/components/home/HomeLoader";

export const metadata: Metadata = {
  title: "Draftsman",
};

export default function HomePage() {
  return <Home />;
}
