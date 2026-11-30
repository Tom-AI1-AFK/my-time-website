import { useSyncExternalStore } from "react";

let unlocked: boolean | null = null;
const listeners = new Set<() => void>();

export const setRecordsUnlocked = (value: boolean | null) => {
  if (unlocked === value) return;
  unlocked = value;
  listeners.forEach((listener) => listener());
};

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

const getSnapshot = () => unlocked;

export const useRecordsUnlocked = () =>
  useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
