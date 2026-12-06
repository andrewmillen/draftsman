"use client";

import type { Issue } from "@/lib/checks";
import { applyFix } from "@/lib/issues";

/**
 * The issues for one door, window or room, inside its own menu: the same ones the issues list
 * shows (they come from the same checks), with the fix right there.
 */
export default function IssueNotes({ issues }: { issues: Issue[] }) {
  if (issues.length === 0) return null;
  return (
    <div className="mt-2.5 flex flex-col gap-1.5">
      {issues.map((issue) => {
        const error = issue.severity === "error";
        return (
          <div
            key={issue.id}
            className={`rounded-xl px-2.5 py-2 text-[11px] leading-snug ${error ? "bg-red-50 text-red-800" : "bg-amber-50 text-amber-800"}`}
          >
            <div className="font-semibold">{issue.title}</div>
            <div className="mt-0.5 opacity-90">{issue.detail}</div>
            {issue.fix && (
              <button
                onClick={() => applyFix(issue.fix!)}
                className={`-ml-1.5 mt-1 rounded-lg px-1.5 py-0.5 text-[11px] font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-200 ${
                  error ? "text-red-700 hover:bg-red-100" : "text-amber-900 hover:bg-amber-100"
                }`}
              >
                {issue.fix.label}
              </button>
            )}
          </div>
        );
      })}
    </div>
  );
}
