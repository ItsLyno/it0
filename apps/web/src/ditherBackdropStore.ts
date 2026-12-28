import { useSyncExternalStore } from "react";

const STORAGE_KEY = "t3code:dither-backdrop:v1";
const listeners = new Set<() => void>();

let currentEnabled: boolean = readStoredValue();
syncRootAttribute(currentEnabled);

function readStoredValue(): boolean {
  if (typeof window === "undefined") return true;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw === "false" || raw === "0") return false;
    return true;
  } catch {
    return true;
  }
}

function syncRootAttribute(enabled: boolean): void {
  if (typeof document === "undefined") return;
  document.documentElement.dataset.ditherBackdrop = enabled ? "on" : "off";
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function getSnapshot(): boolean {
  return currentEnabled;
}

export function setDitherBackdropEnabled(enabled: boolean): void {
  if (currentEnabled === enabled) return;
  currentEnabled = enabled;
  syncRootAttribute(enabled);
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(STORAGE_KEY, enabled ? "true" : "false");
    } catch {
      // Ignore storage quota or private mode errors.
    }
  }
  for (const listener of listeners) listener();
}

export function useDitherBackdropEnabled(): boolean {
  return useSyncExternalStore(subscribe, getSnapshot, () => true);
}
