"use client";

import dynamic from "next/dynamic";

const Editor = dynamic(() => import("./Editor"), {
  ssr: false,
  loading: () => <div className="h-screen bg-paper" />,
});

export default Editor;
