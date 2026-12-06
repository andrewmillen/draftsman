/**
 * Whether snapping is off for this move: ⌘ held (⌥ too, which did it first). Lets a wall, corner,
 * fixture, door or window go exactly where it's put.
 */
export function snapOff(e: { metaKey: boolean; altKey: boolean }): boolean {
  return e.metaKey || e.altKey;
}
