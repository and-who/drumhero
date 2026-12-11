// In-app replacement for window.confirm: a modal that keyboard and pad navigation can operate.
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';

interface ConfirmOptions {
  /** Label of the confirming button; default "OK". */
  confirmLabel?: string;
  /** Styles the confirming button as destructive. */
  danger?: boolean;
}

type Confirm = (message: string, options?: ConfirmOptions) => Promise<boolean>;

const ConfirmContext = createContext<Confirm>((message) => Promise.resolve(window.confirm(message)));

/** Resolves to true if the player confirms, false on Cancel / Esc / back pad. */
export function useConfirm(): Confirm {
  return useContext(ConfirmContext);
}

interface Pending extends ConfirmOptions {
  message: string;
  resolve: (ok: boolean) => void;
}

export function ConfirmProvider({ children }: { children: ReactNode }) {
  const [pending, setPending] = useState<Pending | null>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  // Focus goes back to where it was, so pad navigation continues from there.
  const returnFocus = useRef<Element | null>(null);

  const confirm = useCallback<Confirm>(
    (message, options) =>
      new Promise<boolean>((resolve) => {
        returnFocus.current = document.activeElement;
        setPending({ message, ...options, resolve });
      }),
    [],
  );

  const close = (ok: boolean) => {
    pending?.resolve(ok);
    setPending(null);
    const el = returnFocus.current;
    if (el instanceof HTMLElement && el.isConnected) el.focus({ preventScroll: true });
  };

  useEffect(() => {
    if (!pending) return;
    cancelRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Escape') {
        e.preventDefault();
        close(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pending]);

  return (
    <ConfirmContext.Provider value={confirm}>
      <div className="confirm-host" inert={pending ? true : undefined}>
        {children}
      </div>
      {pending && (
        <div className="dialog-backdrop">
          <div className="dialog" role="dialog" aria-modal="true" aria-labelledby="confirm-message">
            <p id="confirm-message">{pending.message}</p>
            <div className="buttons">
              <button ref={cancelRef} data-nav-default data-nav-back onClick={() => close(false)}>
                Cancel
              </button>
              <button className={pending.danger ? 'danger' : 'primary'} onClick={() => close(true)}>
                {pending.confirmLabel ?? 'OK'}
              </button>
            </div>
          </div>
        </div>
      )}
    </ConfirmContext.Provider>
  );
}
