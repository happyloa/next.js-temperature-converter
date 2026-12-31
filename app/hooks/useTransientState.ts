"use client";

import { useCallback, useEffect, useState } from "react";

/** 顯示一段時間後自動恢復的狀態；重複觸發會重新計時，即使值相同。 */
export function useTransientState<T>(initialValue: T, duration = 2000) {
  const [notification, setNotification] = useState<{ value: T } | null>(null);
  const show = useCallback((value: T) => setNotification({ value }), []);

  useEffect(() => {
    if (!notification) return;
    const timer = window.setTimeout(() => setNotification(null), duration);
    return () => window.clearTimeout(timer);
  }, [duration, notification]);

  return [notification ? notification.value : initialValue, show] as const;
}
