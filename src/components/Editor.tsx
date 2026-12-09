"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import PlanCanvas from "./canvas/PlanCanvas";
import BuildRail from "./BuildRail";
import IssueWatcher from "./IssueWatcher";
import Toolbar from "./Toolbar";
import ToolRail from "./ToolRail";
import SunPanel from "./SunPanel";
import { openDesign, startAutosave, useDesignStore } from "@/lib/designs";
import { LogoMark } from "./ui/Icons";

/**
 * The whole editor, for one of your plans. It's loaded client-only (see EditorLoader) because
 * plans live in localStorage: rendering on the server would show an empty plan and then swap
 * in the saved one.
 */
export default function Editor({ designId }: { designId: string }) {
  // Load the plan before the canvas first renders, so it never draws the previous one.
  const [found] = useState(() => openDesign(designId));
  const name = useDesignStore((s) => s.designs.find((d) => d.id === designId)?.name);

  useEffect(() => {
    if (!found) return;
    return startAutosave(designId);
  }, [found, designId]);

  if (!found) return <MissingPlan />;

  return (
    <div className="relative h-screen overflow-clip bg-paper">
      {/* Clipped, not hidden: overflow (like a tooltip near the edge) must never scroll the editor sideways. */}
      {/* React lifts this into the page head: the tab shows the plan's name. */}
      <title>{name ? `${name} · Draftsman` : "Draftsman"}</title>
      {/* The drawing fills the window; the interface floats over it. */}
      <main className="absolute inset-0">
        <PlanCanvas />
        <ToolRail />
        <BuildRail />
        <SunPanel />
      </main>
      <Toolbar designId={designId} />
      <IssueWatcher />
    </div>
  );
}

function MissingPlan() {
  return (
    <div className="grid h-screen place-items-center bg-paper p-6">
      <title>Plan not found · Draftsman</title>
      <div className="w-full max-w-sm rounded-2xl bg-white p-6 text-center shadow-float">
        <span className="mx-auto grid h-11 w-11 place-items-center rounded-xl bg-ink text-white">
          <LogoMark size={22} />
        </span>
        <h1 className="mt-4 text-base font-semibold text-slate-900">This plan isn&apos;t here</h1>
        <p className="mt-1.5 text-sm leading-relaxed text-slate-500">
          It may have been deleted, or it was made in another browser. Plans are saved in the browser you draw them in.
        </p>
        <Link
          href="/"
          className="mt-5 inline-flex h-10 items-center rounded-xl bg-ink px-4 text-sm font-semibold text-white transition-colors hover:bg-slate-800"
        >
          Go to your plans
        </Link>
      </div>
    </div>
  );
}
