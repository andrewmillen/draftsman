"use client";

import { useEffect, useRef, useState } from "react";
import { usePlanStore } from "@/lib/store";
import type { Issue } from "@/lib/checks";
import { applyFix, showIssue, useIssueStore, useOpenIssues } from "@/lib/issues";
import { EyeRow, POPOVER_SURFACE } from "./ui/primitives";
import { RevisionCloudIcon } from "./ui/Icons";

const LIST_WIDTH = 380;

/** Ink for each severity, shared with the clouds on the drawing. */
export const ISSUE_COLORS = { error: "#c2412d", warning: "#b7791f" } as const;

/** The revision "delta" architects tag changes with: a small triangle with a number in it. */
export function DeltaTag({ number, severity, size = 22 }: { number: number; severity: Issue["severity"]; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden className="shrink-0">
      <path d="M12 2.5 22 20.5H2Z" fill="white" stroke={ISSUE_COLORS[severity]} strokeWidth={1.6} strokeLinejoin="round" />
      <text x="12" y="17.6" textAnchor="middle" fontSize={number > 9 ? 8 : 9.5} fontWeight={700} fill={ISSUE_COLORS[severity]}>
        {number}
      </text>
    </svg>
  );
}

/**
 * The issues hub: a pill in the header counting what's worth fixing, opening a list of each
 * issue with why it matters, a way to find it, and a one-click fix where there's an obvious one.
 * Hidden when there's nothing to report.
 */
export default function IssuesHub() {
  const open = useIssueStore((s) => s.hubOpen);
  const setOpen = useIssueStore((s) => s.setHubOpen);
  const openIssues = useOpenIssues();
  const allIssues = useIssueStore((s) => s.issues);
  const ignoredIds = usePlanStore((s) => s.ignoredIssues);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open, setOpen]);

  const ignored = allIssues.filter((i) => ignoredIds.includes(i.id));
  const errors = openIssues.filter((x) => x.issue.severity === "error").length;
  if (openIssues.length === 0 && !open) return null;

  const tone = errors > 0 ? "bg-red-50 text-red-700 hover:bg-red-100" : "bg-amber-50 text-amber-800 hover:bg-amber-100";

  return (
    <div className="relative" ref={ref}>
      <button
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        className={`flex h-9 items-center gap-1.5 whitespace-nowrap rounded-xl px-2.5 text-xs font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-200 ${
          openIssues.length === 0 ? "text-slate-500 hover:bg-slate-100" : tone
        }`}
      >
        <svg width={16} height={16} viewBox="0 0 24 24" aria-hidden>
          <path d="M12 3 22 20H2Z" fill="none" stroke="currentColor" strokeWidth={2} strokeLinejoin="round" />
          <path d="M12 10v4.5M12 17.2v.1" stroke="currentColor" strokeWidth={2} strokeLinecap="round" />
        </svg>
        {openIssues.length === 0 ? "All clear" : `${openIssues.length} to check`}
      </button>

      {open && <IssueList width={LIST_WIDTH} openIssues={openIssues} ignored={ignored} />}
    </div>
  );
}

function IssueList({
  width,
  openIssues,
  ignored,
}: {
  width: number;
  openIssues: { issue: Issue; number: number }[];
  ignored: Issue[];
}) {
  const showMarkers = usePlanStore((s) => s.showIssueMarkers);
  const toggleMarkers = usePlanStore((s) => s.toggleIssueMarkers);
  const setIgnored = usePlanStore((s) => s.setIssueIgnored);
  const setHovered = useIssueStore((s) => s.setHovered);
  const [showIgnored, setShowIgnored] = useState(false);

  const errors = openIssues.filter((x) => x.issue.severity === "error");
  const warnings = openIssues.filter((x) => x.issue.severity === "warning");

  return (
    <div
      className={`absolute -right-1.5 top-full mt-3 flex max-h-[calc(100vh-96px)] flex-col p-1.5 text-slate-700 ${POPOVER_SURFACE}`}
      style={{ width }}
      onMouseLeave={() => setHovered(null)}
    >
      <div className="flex items-baseline justify-between px-2.5 pb-1 pt-1.5">
        <span className="text-sm font-semibold text-slate-900">Things to check</span>
        <span className="text-[11px] text-slate-400">Checked as you draw</span>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto">
        {openIssues.length === 0 && (
          <p className="px-2.5 py-3 text-[12px] leading-snug text-slate-500">
            Nothing to fix. Doors open freely, openings clear their corners, and every room has a way in.
          </p>
        )}
        {errors.length > 0 && <Section title="Won't work">{errors.map((x) => <IssueRow key={x.issue.id} {...x} />)}</Section>}
        {warnings.length > 0 && (
          <Section title="Worth a look">{warnings.map((x) => <IssueRow key={x.issue.id} {...x} />)}</Section>
        )}

        {ignored.length > 0 && (
          <div className="px-2.5 pb-1 pt-2">
            <button
              onClick={() => setShowIgnored(!showIgnored)}
              className="text-[11px] font-medium text-slate-400 hover:text-slate-700"
            >
              {ignored.length} ignored · {showIgnored ? "Hide" : "Show"}
            </button>
            {showIgnored &&
              ignored.map((issue) => (
                <div key={issue.id} className="mt-1.5 flex items-center gap-2 text-[12px] text-slate-500">
                  <span className="min-w-0 flex-1 truncate">{issue.title}</span>
                  <button
                    onClick={() => setIgnored(issue.id, false)}
                    className="shrink-0 rounded-lg px-1.5 py-0.5 text-[11px] font-semibold text-slate-500 hover:bg-slate-100 hover:text-slate-800"
                  >
                    Restore
                  </button>
                </div>
              ))}
          </div>
        )}
      </div>

      <div className="mt-1 border-t border-slate-100 pt-1">
        <EyeRow
          icon={<RevisionCloudIcon size={18} />}
          label="Mark them on the drawing"
          description="Clouds around what won't work. With this list open, around everything."
          title={showMarkers ? "Hide the marks" : "Show the marks"}
          visible={showMarkers}
          onToggle={toggleMarkers}
        />
      </div>
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="pb-1">
      <div className="px-2.5 pb-1 pt-2 text-[11px] font-semibold uppercase tracking-wide text-slate-400">{title}</div>
      {children}
    </div>
  );
}

function IssueRow({ issue, number }: { issue: Issue; number: number }) {
  const setHovered = useIssueStore((s) => s.setHovered);
  const setOpen = useIssueStore((s) => s.setHubOpen);
  const setIgnored = usePlanStore((s) => s.setIssueIgnored);
  const button =
    "rounded-lg px-2 py-1 text-[11.5px] font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-200";

  return (
    <div
      className="flex gap-2.5 rounded-xl px-2.5 py-2 hover:bg-slate-50"
      onMouseEnter={() => setHovered(issue.id)}
    >
      <DeltaTag number={number} severity={issue.severity} />
      <div className="min-w-0 flex-1">
        <div className="text-[13px] font-semibold leading-snug text-slate-900">{issue.title}</div>
        <p className="mt-0.5 text-[11.5px] leading-snug text-slate-500">{issue.detail}</p>
        <div className="-ml-2 mt-1 flex flex-wrap items-center gap-0.5">
          <button
            onClick={() => {
              // Its own menu opens with the same issue and fix, so the list steps out of the way.
              setOpen(false);
              showIssue(issue);
            }}
            className={`${button} text-slate-600 hover:bg-slate-100`}
          >
            Show me
          </button>
          {issue.fix && (
            <button onClick={() => applyFix(issue.fix!)} className={`${button} text-brand-700 hover:bg-brand-50`}>
              {issue.fix.label}
            </button>
          )}
          <button onClick={() => setIgnored(issue.id, true)} className={`${button} ml-auto text-slate-400 hover:bg-slate-100 hover:text-slate-700`}>
            Ignore
          </button>
        </div>
      </div>
    </div>
  );
}
