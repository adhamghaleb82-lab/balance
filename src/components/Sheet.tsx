import { X } from 'lucide-react';
import { createContext, use, useEffect, useId, useRef, type PointerEvent, type ReactNode } from 'react';

interface SheetControls {
  state: 'open' | 'closed';
  /** Only the front sheet can be used. */
  front: boolean;
  close: () => void;
}
export const SheetContext = createContext<SheetControls | null>(null);

export function useSheet(): SheetControls {
  const sheet = use(SheetContext);
  if (!sheet) throw new Error('Sheet must be rendered by SheetHost');
  return sheet;
}

const inControl = (target: EventTarget): boolean => target instanceof Element && target.closest('button, input, select, a') !== null;

/** Floating glass sheet: drag the header down, tap outside, or press Escape to close. */
export function Sheet({ title, children, footer, leading }: { title: string; children: ReactNode; footer?: ReactNode; leading?: ReactNode }) {
  const { state, front, close } = useSheet();
  const id = useId();
  const panel = useRef<HTMLElement>(null);
  const drag = useRef<{ y: number; time: number; offset: number } | null>(null);

  useEffect(() => {
    if (!front || state !== 'open') return;
    const before = document.activeElement as HTMLElement | null;
    if (!panel.current?.contains(before)) panel.current?.focus({ preventScroll: true });
    const onKey = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') close();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      if (before?.isConnected) before.focus({ preventScroll: true });
    };
  }, [front, state, close]);

  const move = (offset: number, animate: boolean): void => {
    const element = panel.current;
    if (!element) return;
    element.style.transition = animate ? 'transform 0.45s var(--spring)' : 'none';
    // Pulling up resists, like a rubber band.
    element.style.transform = offset ? `translateY(${offset > 0 ? offset : offset / 6}px)` : '';
  };
  const onPointerDown = (event: PointerEvent<HTMLElement>): void => {
    if (inControl(event.target) || !event.isPrimary) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { y: event.clientY, time: event.timeStamp, offset: 0 };
  };
  const onPointerMove = (event: PointerEvent<HTMLElement>): void => {
    if (!drag.current) return;
    drag.current.offset = event.clientY - drag.current.y;
    move(drag.current.offset, false);
  };
  const onPointerEnd = (event: PointerEvent<HTMLElement>): void => {
    const gesture = drag.current;
    drag.current = null;
    if (!gesture) return;
    const speed = gesture.offset / Math.max(1, event.timeStamp - gesture.time);
    if (event.type === 'pointerup' && (gesture.offset > 130 || (gesture.offset > 24 && speed > 0.55))) close();
    else move(0, true);
  };

  return (
    <div className="layer" data-state={state} inert={!front || state === 'closed'}>
      <div className="scrim" onClick={close} aria-hidden />
      <section ref={panel} role="dialog" aria-modal aria-labelledby={id} tabIndex={-1} className="sheet glass-sheet">
        <header
          className="shrink-0 cursor-grab touch-none px-[18px] pt-2 pb-3"
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerEnd}
          onPointerCancel={onPointerEnd}
        >
          <span className="mx-auto mb-2 block h-[5px] w-9 rounded-full bg-fill-2" aria-hidden />
          <div className="grid min-h-10 grid-cols-[40px_1fr_40px] items-center gap-2">
            <span>{leading}</span>
            <h2 id={id} className="truncate text-center text-[17px] font-semibold">{title}</h2>
            <button type="button" className="press grid size-10 place-items-center rounded-full bg-fill" aria-label="Close" onClick={close}>
              <X size={19} strokeWidth={2.2} />
            </button>
          </div>
        </header>
        <div className="sheet-body min-h-0 flex-1">{children}</div>
        {footer && <footer className="sheet-footer shrink-0">{footer}</footer>}
      </section>
    </div>
  );
}
