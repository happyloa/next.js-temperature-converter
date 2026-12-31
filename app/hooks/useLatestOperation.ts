"use client";

import { useCallback, useEffect, useRef } from "react";

/**
 * 確保只有最新一次操作能更新畫面。開始新操作或元件卸載時，前一個操作的 signal
 * 會中止，因此非同步工作完成後只要檢查 signal.aborted，就知道結果是否仍有效。
 */
export function useLatestOperation() {
  const controllerRef = useRef<AbortController | null>(null);

  const beginOperation = useCallback((): AbortSignal => {
    controllerRef.current?.abort();
    const controller = new AbortController();
    controllerRef.current = controller;
    return controller.signal;
  }, []);

  useEffect(() => () => controllerRef.current?.abort(), []);

  return beginOperation;
}
