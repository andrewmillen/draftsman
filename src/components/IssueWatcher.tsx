"use client";

import { useEffect } from "react";
import { useActiveFloor, useFloorBelow } from "@/lib/store";
import { checkFloor } from "@/lib/checks";
import { useIssueStore } from "@/lib/issues";

/** How long the plan has to sit still before it's checked again. */
const SETTLE_MS = 450;

/**
 * Re-checks the plan once it settles, so drags and half-drawn walls don't flash warnings.
 * Renders nothing.
 */
export default function IssueWatcher() {
  const floor = useActiveFloor();
  // The floor below matters too: its stairs come up through this one.
  const below = useFloorBelow();
  const setIssues = useIssueStore((s) => s.setIssues);

  useEffect(() => {
    const timer = setTimeout(() => setIssues(checkFloor(floor, below)), SETTLE_MS);
    return () => clearTimeout(timer);
  }, [floor, below, setIssues]);

  return null;
}
