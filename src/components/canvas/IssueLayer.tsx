"use client";

import { Group, Shape } from "react-konva";
import type { Point } from "@/lib/types";
import type { Issue } from "@/lib/checks";
import { usePlanStore } from "@/lib/store";
import { useIssueStore, useOpenIssues } from "@/lib/issues";
import { PAPER } from "@/lib/drafting";
import { worldToScreen } from "@/lib/units";
import { ISSUE_COLORS } from "../IssuesHub";

/** Screen px between the problem and its cloud. */
const PAD_PX = 12;
/** Roughly how long each scallop is (px). */
const SCALLOP_PX = 14;

let tagFont: string | null = null;
function font(): string {
  if (!tagFont) {
    const family = getComputedStyle(document.documentElement).getPropertyValue("--font-ui-sans").trim();
    tagFont = `700 10px ${family || "system-ui"}, system-ui, sans-serif`;
  }
  return tagFont;
}

/**
 * A revision cloud: the scalloped outline an architect sketches around part of a drawing to
 * say "look here", tagged with a numbered delta that matches the issues list.
 */
function drawCloud(ctx: CanvasRenderingContext2D, box: { x0: number; y0: number; x1: number; y1: number }, color: string, heavy: boolean) {
  const corners: Point[] = [
    { x: box.x0, y: box.y0 },
    { x: box.x1, y: box.y0 },
    { x: box.x1, y: box.y1 },
    { x: box.x0, y: box.y1 },
  ];
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = heavy ? 2.2 : 1.3;
  ctx.lineJoin = "round";
  ctx.beginPath();
  ctx.moveTo(corners[0].x, corners[0].y);
  for (let side = 0; side < 4; side++) {
    const a = corners[side];
    const b = corners[(side + 1) % 4];
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    const n = Math.max(1, Math.round(len / SCALLOP_PX));
    const dx = (b.x - a.x) / n;
    const dy = (b.y - a.y) / n;
    // Outward, for a clockwise trip around the box (y down).
    const step = Math.hypot(dx, dy) || 1;
    const out = { x: dy / step, y: -dx / step };
    const bulge = Math.min(SCALLOP_PX, len / n) * 0.55;
    for (let i = 0; i < n; i++) {
      const p = { x: a.x + dx * (i + 1), y: a.y + dy * (i + 1) };
      const mid = { x: a.x + dx * (i + 0.5) + out.x * bulge, y: a.y + dy * (i + 0.5) + out.y * bulge };
      ctx.quadraticCurveTo(mid.x, mid.y, p.x, p.y);
    }
  }
  ctx.closePath();
  ctx.stroke();
  ctx.restore();
}

function drawDelta(ctx: CanvasRenderingContext2D, at: Point, number: number, color: string) {
  const s = 20;
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(at.x, at.y - s * 0.62);
  ctx.lineTo(at.x + s / 2, at.y + s * 0.38);
  ctx.lineTo(at.x - s / 2, at.y + s * 0.38);
  ctx.closePath();
  ctx.fillStyle = PAPER;
  ctx.fill();
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.4;
  ctx.lineJoin = "round";
  ctx.stroke();
  ctx.fillStyle = color;
  ctx.font = font();
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(String(number), at.x, at.y + 2);
  ctx.restore();
}

/**
 * Clouds around problems in the plan. Those that won't work are always marked (unless markers
 * are switched off); with the issues list open, everything in it is, and the one under the
 * pointer in the list is drawn heavier.
 */
export default function IssueLayer({ zoom, pan }: { zoom: number; pan: Point }) {
  const open = useOpenIssues();
  const hubOpen = useIssueStore((s) => s.hubOpen);
  const hoveredId = useIssueStore((s) => s.hoveredId);
  const showMarkers = usePlanStore((s) => s.showIssueMarkers);

  const shown = open.filter(({ issue }) => issue.area.length > 0 && (hubOpen ? showMarkers || issue.id === hoveredId : showMarkers && issue.severity === "error"));

  // The layer stays mounted even with nothing to show: unmounting it can leave the last clouds
  // painted on screen.
  return (
    <Group listening={false} visible={shown.length > 0}>
      <Shape
        sceneFunc={(context) => {
          const ctx = context._context;
          for (const { issue, number } of shown) drawIssue(ctx, issue, number);
        }}
      />
    </Group>
  );

  function drawIssue(ctx: CanvasRenderingContext2D, issue: Issue, number: number) {
    const pts = issue.area.map((p) => worldToScreen(p, zoom, pan));
    const xs = pts.map((p) => p.x);
    const ys = pts.map((p) => p.y);
    const box = {
      x0: Math.min(...xs) - PAD_PX,
      y0: Math.min(...ys) - PAD_PX,
      x1: Math.max(...xs) + PAD_PX,
      y1: Math.max(...ys) + PAD_PX,
    };
    const color = ISSUE_COLORS[issue.severity];
    drawCloud(ctx, box, color, issue.id === hoveredId);
    drawDelta(ctx, { x: box.x0, y: box.y0 }, number, color);
  }
}
