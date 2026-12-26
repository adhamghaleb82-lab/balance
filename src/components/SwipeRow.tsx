import { Pencil, Trash2 } from 'lucide-react';
import { useEffect, useRef, type PointerEvent, type ReactNode } from 'react';
import { haptic } from '../lib/platform';

const WIDTH = 144;
let closeOpenRow: (() => void) | null = null;

/** Swipe left for Edit and Delete. Tapping the row edits too, so nothing depends on the gesture. */
export function SwipeRow({ children, label, onEdit, onDelete }: { children: ReactNode; label: string; onEdit: () => void; onDelete: () => void }) {
  const row = useRef<HTMLDivElement>(null);
  const actions = useRef<HTMLDivElement>(null);
  const gesture = useRef<{ x: number; y: number; from: number; time: number; active: boolean } | null>(null);
  const offset = useRef(0);
  const moved = useRef(false);

  const place = (value: number, animate: boolean): void => {
    offset.current = value;
    if (!row.current || !actions.current) return;
    row.current.style.transition = animate ? 'transform 0.45s var(--spring)' : 'none';
    row.current.style.transform = value ? `translateX(${value}px)` : '';
    actions.current.style.transition = animate ? 'opacity 0.25s' : 'none';
    actions.current.style.opacity = String(Math.min(1, -value / 90));
    actions.current.inert = value > -WIDTH;
  };
  const close = useRef(() => place(0, true)).current;
  useEffect(() => () => {
    if (closeOpenRow === close) closeOpenRow = null;
  }, [close]);

  const onPointerDown = (event: PointerEvent): void => {
    if (closeOpenRow && closeOpenRow !== close) closeOpenRow();
    moved.current = false;
    if (event.isPrimary && event.button === 0) {
      gesture.current = { x: event.clientX, y: event.clientY, from: offset.current, time: event.timeStamp, active: false };
    }
  };
  const onPointerMove = (event: PointerEvent): void => {
    const start = gesture.current;
    if (!start) return;
    const dx = event.clientX - start.x;
    if (!start.active) {
      if (Math.abs(dx) < 8 || Math.abs(dx) < Math.abs(event.clientY - start.y)) return;
      start.active = true;
      moved.current = true;
      row.current?.setPointerCapture(event.pointerId);
    }
    const next = start.from + dx;
    place(next > 0 ? next / 8 : next < -WIDTH ? -WIDTH + (next + WIDTH) / 5 : next, false);
  };
  const onPointerEnd = (event: PointerEvent): void => {
    const start = gesture.current;
    gesture.current = null;
    if (!start?.active) return;
    const speed = (event.clientX - start.x) / Math.max(1, event.timeStamp - start.time);
    const open = event.type === 'pointerup' && (speed < -0.4 || (speed < 0.4 && offset.current < -WIDTH / 2));
    if (open) haptic();
    place(open ? -WIDTH : 0, true);
    closeOpenRow = open ? close : null;
  };

  return (
    <li className="relative overflow-hidden">
      <div ref={actions} inert className="absolute inset-y-1.5 end-0 flex items-center gap-2 opacity-0" style={{ width: WIDTH - 8 }}>
        <button type="button" aria-label={`Edit ${label}`} className="press grid h-full flex-1 place-items-center rounded-[20px] bg-accent-soft text-accent-ink"
          onClick={() => { close(); onEdit(); }}>
          <Pencil size={19} />
        </button>
        <button type="button" aria-label={`Delete ${label}`} className="press grid h-full flex-1 place-items-center rounded-[20px] bg-bad text-white" onClick={onDelete}>
          <Trash2 size={19} />
        </button>
      </div>
      <div
        ref={row}
        className="touch-pan-y"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerEnd}
        onPointerCancel={onPointerEnd}
      >
        <button
          type="button"
          className="flex min-h-[64px] w-full items-center gap-3 py-2 text-start"
          onClick={() => {
            if (moved.current) return;
            if (offset.current) close();
            else onEdit();
          }}
        >
          {children}
        </button>
      </div>
    </li>
  );
}
