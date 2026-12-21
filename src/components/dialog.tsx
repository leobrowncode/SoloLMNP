"use client";

import { startTransition, useEffect, useRef, type FormEvent, type ReactNode } from "react";
import { CrossIcon } from "./icons";
import { cx, iconButtonClass, InfoTip } from "./ui";

export function Dialog({ open, onClose, title, info, children, wide }: { open: boolean; onClose: () => void; title: string; info?: ReactNode; children: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);
  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onClick={(event) => {
        if (event.target === ref.current) onClose();
      }}
      className={cx("soft-dialog m-auto w-[calc(100%-2rem)] rounded-card bg-card p-0 text-ink shadow-soft-hover", wide ? "max-w-3xl" : "max-w-lg")}
    >
      {open ? (
        <div>
          <header className="flex items-center justify-between px-6 pt-5 pb-1">
            <h2 className="flex items-center gap-1.5 text-lg font-semibold tracking-tight">
              {title}
              {info ? <InfoTip align="start">{info}</InfoTip> : null}
            </h2>
            <button type="button" onClick={onClose} aria-label="Fermer" className={iconButtonClass()}>
              <CrossIcon />
            </button>
          </header>
          <div className="px-6 pt-3 pb-6">{children}</div>
        </div>
      ) : null}
    </dialog>
  );
}

/** Unlike `<form action>`, keeps what the user typed when the server rejects the input. */
export function submitAction(dispatch: (formData: FormData) => void) {
  return (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const formData = new FormData(event.currentTarget, (event.nativeEvent as SubmitEvent).submitter);
    startTransition(() => dispatch(formData));
  };
}

export function FormMessage({ state }: { state: { ok: boolean; error?: string; message?: string } | null }) {
  if (!state) return null;
  if (!state.ok) return <p role="alert" className="text-sm text-negative">{state.error}</p>;
  return state.message ? <p className="text-sm text-positive">{state.message}</p> : null;
}
