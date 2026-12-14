"use client";

import { useEffect, useRef, useState } from "react";
import { Group, Rect, Text } from "react-konva";
import type { KonvaEventObject } from "konva/lib/Node";
import { BLUE_PENCIL, LETTER_SPACING_EM } from "@/lib/drafting";
import { NOTE_LINE_HEIGHT, NOTE_SIZE_ORDER, NOTE_SIZES, letteringWidthEm, noteBox } from "@/lib/notes";
import { PIXELS_PER_FOOT, screenToWorld, worldToScreen } from "@/lib/units";
import type { Note, NoteSize, Point } from "@/lib/types";
import { FLOATING_SURFACE } from "../ui/primitives";
import { PencilIcon, TrashIcon } from "../ui/Icons";

/** Lettering height on screen. */
export function notePx(size: NoteSize, zoom: number): number {
  return NOTE_SIZES[size].heightFt * PIXELS_PER_FOOT * zoom;
}

/** Notes, lettered in the hand font: ink on the plan, red pencil on the sketch. */
export function NoteDrawings({
  list,
  zoom,
  pan,
  font,
  color,
  selectedId = null,
  hiddenId = null,
  moved = null,
}: {
  list: Note[];
  zoom: number;
  pan: Point;
  font: string;
  color: string;
  selectedId?: string | null;
  /** The one being typed in (its editor shows it instead). */
  hiddenId?: string | null;
  /** The one being dragged, and where it is now. */
  moved?: { id: string; at: Point } | null;
}) {
  return (
    <Group listening={false}>
      {list.map((n) => {
        if (n.id === hiddenId) return null;
        const note = moved?.id === n.id ? { ...n, at: moved.at } : n;
        const s = worldToScreen(note.at, zoom, pan);
        const px = notePx(note.size, zoom);
        const selected = note.id === selectedId;
        const box = noteBox(note, font);
        const a = worldToScreen({ x: box.x0, y: box.y0 }, zoom, pan);
        const b = worldToScreen({ x: box.x1, y: box.y1 }, zoom, pan);
        return (
          <Group key={note.id}>
            {selected && (
              <Rect
                x={a.x - 5}
                y={a.y - 4}
                width={b.x - a.x + 10}
                height={b.y - a.y + 8}
                stroke={BLUE_PENCIL}
                strokeWidth={1}
                dash={[4, 3]}
                cornerRadius={3}
              />
            )}
            <Text
              x={s.x}
              y={s.y}
              text={note.text}
              fontSize={px}
              lineHeight={NOTE_LINE_HEIGHT}
              fontFamily={font}
              letterSpacing={px * LETTER_SPACING_EM}
              fill={selected ? BLUE_PENCIL : color}
            />
          </Group>
        );
      })}
    </Group>
  );
}

/** Something to grab on each note of the plan's: click to pick (or change) it, drag to move it. */
export function NoteHits({
  list,
  zoom,
  pan,
  font,
  draggable,
  onPick,
  onEdit,
  onStart,
  onDrag,
  onDrop,
  onEnd,
}: {
  list: Note[];
  zoom: number;
  pan: Point;
  font: string;
  draggable: boolean;
  onPick: (note: Note) => void;
  onEdit: (note: Note) => void;
  /** A drag begins (before it's moved). */
  onStart?: (note: Note) => void;
  /** Where it's been dragged to, to the inch. */
  onDrag: (id: string, at: Point) => void;
  onDrop: (id: string, at: Point) => void;
  /** A drag is over, dropped or not. */
  onEnd?: () => void;
}) {
  const grab = useRef<{ pointer: Point; at: Point } | null>(null);
  const placed = (e: KonvaEventObject<DragEvent>, note: Note): Point | null => {
    const pointer = e.target.getStage()?.getPointerPosition();
    if (!pointer || !grab.current) return null;
    const a = screenToWorld(grab.current.pointer, zoom, pan);
    const b = screenToWorld(pointer, zoom, pan);
    const inch = (v: number) => Math.round(v * 12) / 12;
    return { x: inch(note.at.x + b.x - a.x), y: inch(note.at.y + b.y - a.y) };
  };
  const setCursor = (e: KonvaEventObject<MouseEvent>, cursor: string) => {
    const container = e.target.getStage()?.container();
    if (container) container.style.cursor = cursor;
  };
  return (
    <Group>
      {list.map((note) => {
        const box = noteBox(note, font);
        const a = worldToScreen({ x: box.x0, y: box.y0 }, zoom, pan);
        const b = worldToScreen({ x: box.x1, y: box.y1 }, zoom, pan);
        return (
          <Rect
            key={note.id}
            name="note"
            x={a.x - 5}
            y={a.y - 4}
            width={b.x - a.x + 10}
            height={b.y - a.y + 8}
            fill="#000"
            opacity={0}
            draggable={draggable}
            onMouseEnter={(e) => setCursor(e, draggable ? "move" : "text")}
            onMouseLeave={(e) => setCursor(e, "")}
            onMouseDown={(e) => {
              const pointer = e.target.getStage()?.getPointerPosition();
              grab.current = pointer ? { pointer, at: note.at } : null;
            }}
            onClick={() => (draggable ? onPick(note) : onEdit(note))}
            onDblClick={() => onEdit(note)}
            onDragStart={() => {
              onPick(note);
              onStart?.(note);
            }}
            onDragMove={(e) => {
              e.target.position({ x: a.x - 5, y: a.y - 4 });
              const at = placed(e, note);
              if (at) onDrag(note.id, at);
            }}
            onDragEnd={(e) => {
              e.target.position({ x: a.x - 5, y: a.y - 4 });
              const at = placed(e, note);
              grab.current = null;
              if (at) onDrop(note.id, at);
              onEnd?.();
            }}
          />
        );
      })}
    </Group>
  );
}

/**
 * Typing a note, in place: a field lettered in the same hand and size as the note will be.
 * Enter (or clicking away, or Esc) puts it down; ⇧Enter starts a new line.
 */
export function NoteEditor({
  anchor,
  px,
  font,
  color,
  initial,
  onDone,
}: {
  /** Screen point of the note's top-left. */
  anchor: Point;
  px: number;
  font: string;
  color: string;
  initial: string;
  onDone: (text: string) => void;
}) {
  const [text, setText] = useState(initial);
  const ref = useRef<HTMLTextAreaElement>(null);
  const doneRef = useRef(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.focus();
    el.setSelectionRange(el.value.length, el.value.length);
  }, []);
  const finish = () => {
    if (doneRef.current) return;
    doneRef.current = true;
    onDone(text);
  };
  const lines = text.split("\n");
  const width = Math.max(px * 2, ...lines.map((l) => letteringWidthEm(l + "M", font) * px)) + 4;

  return (
    <textarea
      ref={ref}
      value={text}
      rows={lines.length}
      spellCheck={false}
      aria-label="Note"
      onChange={(e) => setText(e.target.value)}
      onBlur={finish}
      onMouseDown={(e) => e.stopPropagation()}
      onKeyDown={(e) => {
        if ((e.key === "Enter" && !e.shiftKey) || e.key === "Escape") {
          e.preventDefault();
          finish();
        }
      }}
      className="absolute z-20 resize-none overflow-hidden rounded-[3px] border-0 bg-transparent p-0 outline-dashed outline-1 outline-offset-4"
      style={{
        left: anchor.x,
        top: anchor.y,
        width,
        fontFamily: font,
        fontSize: px,
        lineHeight: NOTE_LINE_HEIGHT,
        letterSpacing: `${LETTER_SPACING_EM}em`,
        color,
        caretColor: color,
        outlineColor: BLUE_PENCIL,
      }}
    />
  );
}

/** For the selected note: its size, change what it says, take it out. Floats above it. */
export function NoteMenu({
  anchor,
  size,
  onSize,
  onEdit,
  onDelete,
}: {
  /** Screen point at the middle of the note's top edge. */
  anchor: Point;
  size: NoteSize;
  onSize: (size: NoteSize) => void;
  onEdit: () => void;
  onDelete: () => void;
}) {
  return (
    <div
      className={`absolute z-20 flex -translate-x-1/2 -translate-y-full items-center gap-1 p-1 animate-pop-in ${FLOATING_SURFACE}`}
      style={{ left: anchor.x, top: anchor.y - 12 }}
      onMouseDown={(e) => e.stopPropagation()}
    >
      <div className="flex gap-0.5 rounded-lg bg-slate-100 p-0.5">
        {NOTE_SIZE_ORDER.map((id) => (
          <button
            key={id}
            onClick={() => onSize(id)}
            aria-pressed={size === id}
            title={`${NOTE_SIZES[id].label} lettering (Tab steps the size)`}
            className={`rounded-md px-2 py-1 text-[11.5px] font-semibold transition-colors ${
              size === id ? "bg-white text-slate-900 shadow-sm" : "text-slate-500 hover:text-slate-900"
            }`}
          >
            {NOTE_SIZES[id].label}
          </button>
        ))}
      </div>
      <button
        onClick={onEdit}
        title="Change what it says (Enter)"
        aria-label="Change what it says"
        className="grid h-8 w-8 place-items-center rounded-lg text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900"
      >
        <PencilIcon size={16} />
      </button>
      <button
        onClick={onDelete}
        title="Delete (X)"
        aria-label="Delete note"
        className="grid h-8 w-8 place-items-center rounded-lg text-red-600 transition-colors hover:bg-red-50"
      >
        <TrashIcon size={16} />
      </button>
    </div>
  );
}
