"use client";

import { useEffect, useState } from "react";
import { HAND_FONT_FALLBACK } from "@/lib/drafting";

/**
 * The architectural hand-lettering font, as a family string Konva can draw with.
 *
 * next/font exposes the self-hosted font through a CSS variable set in the root layout. Canvas
 * text doesn't re-render when a web font arrives, so we return the fallback until the font has
 * actually loaded, and the change then redraws every label.
 */
export function useHandFont(): string {
  const [family, setFamily] = useState(HAND_FONT_FALLBACK);

  useEffect(() => {
    const loaded = getComputedStyle(document.documentElement).getPropertyValue("--font-architects").trim();
    if (!loaded) return;
    let cancelled = false;
    document.fonts.load(`16px ${loaded}`).then(() => {
      if (!cancelled) setFamily(loaded);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  return family;
}
