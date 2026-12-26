import { useSyncExternalStore } from 'react';
import { createInitialState, readState } from './state';
import type { AppState } from './types';

export const STORAGE_KEY = 'balance:v1';

type Listener = () => void;
const listeners = new Set<Listener>();
let saveFailed: (() => void) | null = null;

function load(): AppState {
  let saved: string | null = null;
  try {
    saved = localStorage.getItem(STORAGE_KEY);
    return saved ? readState(JSON.parse(saved)) : createInitialState();
  } catch {
    // Keep unreadable data aside instead of overwriting it with an empty app.
    try {
      if (saved) localStorage.setItem(`${STORAGE_KEY}:damaged`, saved);
    } catch {
      /* storage is unavailable */
    }
    return createInitialState();
  }
}

let state = load();

export const getState = (): AppState => state;

let pendingSave: ReturnType<typeof setTimeout> | undefined;

function save(): void {
  clearTimeout(pendingSave);
  pendingSave = undefined;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    saveFailed?.();
  }
}

/**
 * Saves right away, so a purchase survives the app being closed a moment later.
 * `lazy` is for sliders: the screen updates at once and the write waits for the finger.
 */
export function setState(next: AppState | ((current: AppState) => AppState), { lazy = false } = {}): void {
  const value = typeof next === 'function' ? next(state) : next;
  if (value === state) return;
  state = value;
  if (lazy) {
    clearTimeout(pendingSave);
    pendingSave = setTimeout(save, 250);
  } else save();
  listeners.forEach((listener) => listener());
}

/** Called when the phone refuses to save (storage full or blocked). */
export const onSaveFailed = (handler: () => void): void => {
  saveFailed = handler;
};

/**
 * Runs a change and returns a way to take it back. Undo declines (returns false)
 * if something else changed in the meantime, so it can never erase newer data.
 */
export function undoable(change: () => void): () => boolean {
  const before = state;
  change();
  const after = state;
  return () => {
    if (state !== after) return false;
    setState(before);
    return true;
  };
}

const subscribe = (listener: Listener): (() => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

export const useAppState = (): AppState => useSyncExternalStore(subscribe, getState, getState);

if (typeof window !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && pendingSave) save();
  });
  // Two Safari tabs stay in step.
  window.addEventListener('storage', (event) => {
    if (event.key !== STORAGE_KEY) return;
    state = load();
    listeners.forEach((listener) => listener());
  });
}
