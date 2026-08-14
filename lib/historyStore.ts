import { useSyncExternalStore, useCallback } from "react";

export interface HistoryItem {
  id: string;
  source: string;
  target: string;
  sourceLang: string;
  targetLang: string;
  timestamp: number;
  mode?: string;
}

const STORAGE_KEY = "vozlink_history";
let cachedHistory: HistoryItem[] | null = null;
const listeners = new Set<() => void>();

function notify() {
  for (const listener of listeners) {
    listener();
  }
}

function getStoredSnapshot(): HistoryItem[] {
  if (typeof window === "undefined") return [];
  if (cachedHistory !== null) return cachedHistory;

  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    cachedHistory = raw ? JSON.parse(raw) : [];
  } catch (err) {
    console.error("Failed to parse history from storage:", err);
    cachedHistory = [];
  }

  return cachedHistory || [];
}

const emptyServerSnapshot: HistoryItem[] = [];
function getServerSnapshot(): HistoryItem[] {
  return emptyServerSnapshot;
}

function subscribe(callback: () => void) {
  listeners.add(callback);
  return () => {
    listeners.delete(callback);
  };
}

export function useHistoryStore() {
  const history = useSyncExternalStore(subscribe, getStoredSnapshot, getServerSnapshot);

  const updateHistory = useCallback((updater: (prev: HistoryItem[]) => HistoryItem[]) => {
    const prev = getStoredSnapshot();
    const next = updater(prev);
    cachedHistory = next;
    if (typeof window !== "undefined") {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      } catch (err) {
        console.error("Failed to save history to storage:", err);
      }
    }
    notify();
  }, []);

  const clearHistory = useCallback(() => {
    cachedHistory = [];
    if (typeof window !== "undefined") {
      try {
        localStorage.removeItem(STORAGE_KEY);
      } catch (err) {
        console.error("Failed to clear history from storage:", err);
      }
    }
    notify();
  }, []);

  const importHistory = useCallback((newItems: HistoryItem[], replace = false) => {
    const prev = getStoredSnapshot();
    let merged: HistoryItem[];

    if (replace) {
      merged = newItems;
    } else {
      const existingIds = new Set(prev.map(item => item.id));
      const filteredNew = newItems.filter(item => !existingIds.has(item.id));
      merged = [...filteredNew, ...prev];
    }

    cachedHistory = merged;
    if (typeof window !== "undefined") {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(merged));
      } catch (err) {
        console.error("Failed to save imported history:", err);
      }
    }
    notify();
  }, []);

  return { history, updateHistory, clearHistory, importHistory };
}
