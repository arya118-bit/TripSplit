'use client';

import { createContext, useCallback, useContext, useState } from 'react';
import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react';

const ToastContext = createContext({
  showToast: () => {},
  success: () => {},
  error: () => {},
  info: () => {},
});

export function useToast() {
  return useContext(ToastContext);
}

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);

  const dismiss = useCallback((id) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const showToast = useCallback(
    ({ title, description = '', variant = 'info', duration = 3600 }) => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      setToasts((prev) => [...prev.slice(-3), { id, title, description, variant }]);
      if (duration > 0) {
        setTimeout(() => {
          dismiss(id);
        }, duration);
      }
      return id;
    },
    [dismiss]
  );

  const value = {
    showToast,
    success: (title, description = '') =>
      showToast({ title, description, variant: 'success' }),
    error: (title, description = '') =>
      showToast({ title, description, variant: 'error', duration: 4800 }),
    info: (title, description = '') =>
      showToast({ title, description, variant: 'info' }),
  };

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div
        aria-live="polite"
        aria-atomic="true"
        className="pointer-events-none fixed right-4 bottom-4 z-[70] flex w-full max-w-sm flex-col gap-2.5 px-2 sm:px-0"
      >
        {toasts.map((toast) => {
          const isSuccess = toast.variant === 'success';
          const isError = toast.variant === 'error';
          return (
            <div
              key={toast.id}
              className={`pointer-events-auto flex items-start gap-3 rounded-xl border px-4 py-3 shadow-lg transition-all duration-200 animate-editorial-enter ${
                isSuccess
                  ? 'border-[#173D32]/20 bg-[#173D32] text-[#F7F4EC]'
                  : isError
                  ? 'border-[#B43F2B]/25 bg-[#FFF7F5] text-[#7F2315]'
                  : 'border-[#E4DED0] bg-white text-[#252B28]'
              }`}
            >
              {isSuccess ? (
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#D5E4D4]" />
              ) : isError ? (
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#B43F2B]" />
              ) : (
                <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#173D32]" />
              )}
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium leading-snug">{toast.title}</p>
                {toast.description && (
                  <p
                    className={`mt-0.5 text-xs ${
                      isSuccess
                        ? 'text-[#D5E4D4]'
                        : isError
                        ? 'text-[#9C3B2B]'
                        : 'text-[#5A635E]'
                    }`}
                  >
                    {toast.description}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => dismiss(toast.id)}
                aria-label="Dismiss notification"
                className={`rounded-md p-1 transition ${
                  isSuccess
                    ? 'text-[#D5E4D4] hover:bg-white/10 hover:text-white'
                    : 'text-[#5A635E] hover:bg-black/5 hover:text-[#252B28]'
                }`}
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
}
