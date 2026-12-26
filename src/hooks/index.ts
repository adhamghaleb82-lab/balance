import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { reducedMotion } from '../lib/platform';

/** The current time, refreshed every minute and whenever the app comes back to the front. */
export function useNow(): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const refresh = (): void => {
      if (!document.hidden) setNow(new Date());
    };
    const timer = setInterval(refresh, 60_000);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, []);
  return now;
}

/** Eases towards the target every frame. Retargets smoothly while moving. */
export function useTween(target: number, duration = 650, initial = target): number {
  const [value, setValue] = useState(initial);
  const current = useRef(initial);
  useEffect(() => {
    const from = current.current;
    if (from === target) return;
    if (reducedMotion() || document.hidden) {
      current.current = target;
      setValue(target);
      return;
    }
    let frame = 0;
    let start: number | null = null;
    const tick = (time: number): void => {
      start ??= time;
      const progress = Math.min(1, (time - start) / duration);
      const eased = 1 - (1 - progress) ** 4;
      current.current = progress === 1 ? target : from + (target - from) * eased;
      setValue(current.current);
      if (progress < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    // If the page is hidden mid-animation, frames stop. Land on the real number anyway.
    const settle = setTimeout(() => {
      cancelAnimationFrame(frame);
      current.current = target;
      setValue(target);
    }, duration + 250);
    return () => {
      cancelAnimationFrame(frame);
      clearTimeout(settle);
    };
  }, [target, duration]);
  return value;
}

export function useWidth<T extends Element>(): [RefObject<T | null>, number] {
  const ref = useRef<T>(null);
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const element = ref.current;
    if (!element) return;
    const measure = (): void => setWidth(Math.round(element.getBoundingClientRect().width));
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  return [ref, width];
}

/** Lifts sheets above the iPhone keyboard, which covers the page instead of resizing it. */
export function useKeyboardInset(): void {
  useEffect(() => {
    const viewport = window.visualViewport;
    if (!viewport) return;
    const update = (): void => {
      const covered = window.innerHeight - viewport.height - viewport.offsetTop;
      const inset = covered > 80 && viewport.scale < 1.05 ? Math.round(covered) : 0;
      document.documentElement.style.setProperty('--keyboard', `${inset}px`);
    };
    viewport.addEventListener('resize', update);
    viewport.addEventListener('scroll', update);
    return () => {
      viewport.removeEventListener('resize', update);
      viewport.removeEventListener('scroll', update);
    };
  }, []);
}
