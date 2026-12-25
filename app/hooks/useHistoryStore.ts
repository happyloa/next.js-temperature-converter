"use client";

import {
  startTransition,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";

import { HISTORY_STORAGE_KEY, parseHistoryPayload } from "../lib/history";
import { readWithFallback, writeWithFallback } from "../lib/storage";
import type { HistoryEntry } from "../types/history";

const MAX_HISTORY_ENTRIES = 8;

/**
 * 封裝歷史紀錄的讀寫，包含 localStorage 與 sessionStorage 的 fallback 邏輯。
 * 只有使用者操作會寫入 storage；從其他分頁同步來的內容不回寫，避免分頁互相覆蓋。
 */
export function useHistoryStore() {
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const historyRef = useRef<HistoryEntry[]>([]);
  const storageRef = useRef<"local" | "session">("local");

  useEffect(() => {
    const syncFromStorage = () => {
      const restored = readWithFallback(
        HISTORY_STORAGE_KEY,
        parseHistoryPayload,
      );
      if (restored) storageRef.current = restored.name;
      historyRef.current = restored?.data ?? [];
      startTransition(() => setHistory(historyRef.current));
    };
    const handleStorage = (event: StorageEvent) => {
      // 退回 sessionStorage 時，紀錄只屬於此分頁。
      if (storageRef.current === "session") return;
      // key 為 null 代表其他分頁呼叫了 storage.clear()。
      if (event.key === null || event.key === HISTORY_STORAGE_KEY) {
        syncFromStorage();
      }
    };

    syncFromStorage();
    window.addEventListener("storage", handleStorage);
    return () => window.removeEventListener("storage", handleStorage);
  }, []);

  const commitHistory = useCallback((next: HistoryEntry[]) => {
    historyRef.current = next;
    setHistory(next);
    const succeededWith = writeWithFallback(
      HISTORY_STORAGE_KEY,
      next.length > 0 ? JSON.stringify(next) : null,
      storageRef.current,
    );
    if (succeededWith) storageRef.current = succeededWith;
  }, []);

  const addHistoryEntry = useCallback(
    (entry: HistoryEntry) =>
      commitHistory(
        [entry, ...historyRef.current].slice(0, MAX_HISTORY_ENTRIES),
      ),
    [commitHistory],
  );

  const clearHistory = useCallback(() => commitHistory([]), [commitHistory]);

  return {
    history,
    addHistoryEntry,
    clearHistory,
  };
}
