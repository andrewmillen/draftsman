/**
 * Whether snapping is off for this move: ⌘ held. Lets a wall, corner, fixture, door or window go
 * exactly where it's put. (⌥ did this once too; it duplicates now, as an ⌥-drag does in Figma.)
 */
export function snapOff(e: { metaKey: boolean }): boolean {
  return e.metaKey;
}
