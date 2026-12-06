"use client";

import dynamic from "next/dynamic";

// Client-only, like the editor: the list of plans lives in this browser's storage.
const Home = dynamic(() => import("./Home"), {
  ssr: false,
  loading: () => <div className="h-screen bg-paper" />,
});

export default Home;
