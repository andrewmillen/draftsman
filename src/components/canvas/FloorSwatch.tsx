import type { FloorMaterial } from "@/lib/types";

/** A little sample of each floor finish, drawn the way it's hatched on the plan. */
export default function FloorSwatch({ material, className }: { material: FloorMaterial | null; className?: string }) {
  const W = 64;
  const H = 30;
  const lines: string[] = [];
  const dots: [number, number][] = [];
  let polys: string[] = [];

  switch (material) {
    case null:
      lines.push(`M 4 ${H - 4} L ${W - 4} 4`);
      break;
    case "hardwood":
    case "vinyl": {
      const step = material === "hardwood" ? 5 : 7.5;
      for (let y = step, row = 0; y < H; y += step, row++) {
        lines.push(`M 0 ${y} H ${W}`);
      }
      for (let y = 0, row = 0; y < H; y += step, row++) {
        const joints = material === "hardwood" ? [(row * 23) % 40 + 6, ((row * 23) % 40) + 34] : [(row % 3) * 10 + 8, (row % 3) * 10 + 40];
        for (const x of joints) if (x < W) lines.push(`M ${x} ${y} V ${y + step}`);
      }
      break;
    }
    case "tile":
      for (let y = 10; y < H; y += 10) lines.push(`M 0 ${y} H ${W}`);
      for (let y = 0, row = 0; y < H; y += 10, row++) {
        for (let x = ((row % 3) * 20) / 3; x < W; x += 20) lines.push(`M ${x} ${y} V ${y + 10}`);
      }
      break;
    case "herringbone": {
      const w = 4;
      const l = 14;
      const out: string[] = [];
      for (let m = -3; m <= 4; m++) {
        for (let k = -6; k <= 12; k++) {
          const x = k * w + m * l;
          const y = k * w - m * l;
          out.push(`M ${x} ${y} h ${l} v ${w} h ${-l} Z`, `M ${x} ${y + w} h ${w} v ${l} h ${-w} Z`);
        }
      }
      polys = out;
      break;
    }
    case "flagstone": {
      // Courses 8 and 12 deep, slabs of mixed lengths.
      const rows = [0, 12, 20, 30];
      for (const y of rows.slice(1, -1)) lines.push(`M 0 ${y} H ${W}`);
      const joints = [
        [14, 34, 52],
        [9, 27, 47],
        [18, 40, 58],
      ];
      joints.forEach((xs, r) => xs.forEach((x) => lines.push(`M ${x} ${rows[r]} V ${rows[r + 1]}`)));
      lines.push("M 14 6 H 34");
      break;
    }
    case "garage":
    case "carpet":
    case "concrete": {
      const cell = material === "carpet" ? 3.2 : material === "garage" ? 6.5 : 5;
      // A garage slab: a saw-cut joint across the middle of the sample.
      if (material === "garage") lines.push(`M ${W / 2} 0 V ${H}`, `M 0 ${H / 2} H ${W}`);
      let seed = 7;
      const rand = () => ((seed = (seed * 9301 + 49297) % 233280) / 233280);
      for (let x = 0; x < W; x += cell) for (let y = 0; y < H; y += cell) dots.push([x + rand() * cell, y + rand() * cell]);
      if (material === "concrete" || material === "garage") {
        for (let i = 0; i < 7; i++) {
          const x = 5 + rand() * (W - 10);
          const y = 4 + rand() * (H - 8);
          polys.push(`M ${x} ${y - 2} l 2 3.4 h -4 Z`);
        }
      }
      break;
    }
  }

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className={className} aria-hidden preserveAspectRatio="xMidYMid slice">
      <g stroke="currentColor" strokeWidth={0.8} fill="none">
        {lines.length > 0 && <path d={lines.join(" ")} />}
        {material === "herringbone" && <path d={polys.join(" ")} transform={`translate(${W / 2} ${H / 2}) rotate(-45) translate(-20 0)`} />}
        {(material === "concrete" || material === "garage") && <path d={polys.join(" ")} />}
      </g>
      {dots.length > 0 && (
        <g fill="currentColor" opacity={0.75}>
          {dots.map(([x, y], i) => (
            <rect key={i} x={x} y={y} width={0.9} height={0.9} />
          ))}
        </g>
      )}
    </svg>
  );
}
