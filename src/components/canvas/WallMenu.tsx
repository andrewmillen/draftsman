"use client";

import type { Wall, WallType } from "@/lib/types";
import {
  WALL_BUILDS,
  WALL_KINDS,
  WALL_MATERIALS,
  thicknessName,
  thicknessOptionsIn,
  wallBuild,
  wallKind,
  wallMaterial,
  type WallKind,
  type WallPick,
} from "@/lib/wallTypes";
import { Chip, Row } from "../ui/primitives";

type MenuWall = Pick<Wall, "build" | "thickness" | "type" | "typeLocked">;

const KIND_CHIPS: Record<WallKind, string> = {
  wall: "Wall",
  interior: "Interior",
  half: "Half wall",
  line: "Room line",
  fence: "Fence",
};

/** How to use each kind, for its tooltip. */
export const WALL_KIND_TIPS: Record<WallKind, string> = {
  wall: "Exterior or interior, worked out from the rooms around it",
  interior: "Stays interior wherever it is: lay out the rooms first, draw the outside after",
  half: WALL_BUILDS.half.description,
  line: WALL_BUILDS.line.description,
  fence: WALL_BUILDS.fence.description,
};

/**
 * What walls are, and built of what: a row of kinds, then for walls and interior walls each
 * material in the thicknesses it comes in. Outside walls only come 6" thick or more. For one
 * wall or several at once (a chip is lit when they all agree).
 */
export default function WallMenu({ walls, onPick }: { walls: MenuWall[]; onPick: (pick: WallPick) => void }) {
  const kinds = new Set(walls.map(wallKind));
  const kind = kinds.size === 1 ? [...kinds][0] : null;
  const built = walls.every((w) => wallKind(w) === "wall" || wallKind(w) === "interior");
  // Thicknesses that suit them all: interior ones only if none of them is outside.
  const role: WallType = walls.every((w) => w.type === "interior" || wallKind(w) === "interior") ? "interior" : "exterior";
  const materials = new Set(walls.map(wallMaterial));
  const sizes = new Set(walls.map((w) => Math.round(w.thickness * 24) / 2));
  const material = materials.size === 1 ? [...materials][0] : null;

  return (
    <>
      <Row label="Kind">
        {WALL_KINDS.map((k) => (
          <Chip key={k} active={kind === k} onClick={() => onPick({ kind: k })} title={WALL_KIND_TIPS[k]}>
            {KIND_CHIPS[k]}
          </Chip>
        ))}
      </Row>
      {built &&
        WALL_MATERIALS.map((m) => (
          <Row key={m} label={WALL_BUILDS[m].label}>
            {thicknessOptionsIn(m, role).map((t) => (
              <Chip
                key={t}
                active={material === m && sizes.size === 1 && sizes.has(t)}
                onClick={() => onPick({ material: m, thicknessIn: t })}
                title={WALL_BUILDS[m].description}
              >
                {thicknessName(m, t)}
              </Chip>
            ))}
          </Row>
        ))}
      {kind && (
        <p className="mt-1 border-t border-slate-100 pt-2.5 text-[11px] leading-snug text-slate-500">
          {kind === "wall" || kind === "interior"
            ? material
              ? WALL_BUILDS[material].description
              : WALL_KIND_TIPS[kind]
            : WALL_BUILDS[wallBuild(walls[0])].description}
          {kind === "interior" && (
            <span className="mt-1 block">
              Make an outside one a Wall once the house is drawn: it grows outward, so the room keeps its size.
            </span>
          )}
          {kind === "wall" && role === "exterior" && (
            <span className="mt-1 block">Outside walls are 6&quot; thick at least.</span>
          )}
        </p>
      )}
    </>
  );
}
