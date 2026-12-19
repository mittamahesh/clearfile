"use client";

import { createContext, type ReactNode, useCallback, useContext, useEffect, useState } from "react";

type Notify = (message: string) => void;

const ToastContext = createContext<Notify>(() => undefined);

/** Send a short message to the bottom of the screen. Safe to call from any client component. */
export function useNotify(): Notify {
  return useContext(ToastContext);
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [message, setMessage] = useState<{ text: string; id: number } | null>(null);

  const notify = useCallback<Notify>((text) => setMessage({ text, id: Date.now() }), []);

  useEffect(() => {
    if (!message) return;
    const timer = window.setTimeout(() => setMessage(null), 5000);
    return () => window.clearTimeout(timer);
  }, [message]);

  return (
    <ToastContext.Provider value={notify}>
      {children}
      <div
        role="status"
        aria-live="polite"
        className="pointer-events-none fixed inset-x-0 bottom-24 z-50 flex justify-center px-4 md:bottom-6"
      >
        {message ? (
          <p
            key={message.id}
            className="pointer-events-auto m-0 max-w-md rounded-control border border-line-control bg-toast-bg px-4 py-3 text-[13px] text-toast-fg"
          >
            {message.text}
          </p>
        ) : null}
      </div>
    </ToastContext.Provider>
  );
}
