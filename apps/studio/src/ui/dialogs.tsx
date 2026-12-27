import { Icon } from "@opening-studio/chess-ui";
import { Fragment, useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from "react";
import { create } from "zustand";

// ---------------------------------------------------------------- imperative dialogs

interface OpenDialog {
  id: number;
  node: ReactNode;
}
const useDialogs = create<{ open: OpenDialog[] }>()(() => ({ open: [] }));
let nextId = 1;

/** Shows a dialog and resolves with whatever it closes with, or null when it is dismissed. */
export function openDialog<T>(render: (close: (result: T | null) => void) => ReactNode): Promise<T | null> {
  return new Promise((resolve) => {
    const id = nextId++;
    const close = (result: T | null) => {
      useDialogs.setState((s) => ({ open: s.open.filter((d) => d.id !== id) }));
      resolve(result);
    };
    useDialogs.setState((s) => ({ open: [...s.open, { id, node: render(close) }] }));
  });
}

export const DialogHost = () => useDialogs((s) => s.open).map((d) => <Fragment key={d.id}>{d.node}</Fragment>);

export function Modal(props: {
  title: string;
  onClose: () => void;
  children: ReactNode;
  size?: "small" | "medium" | "drawer";
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    const dialog = ref.current!;
    if (!dialog.open) dialog.showModal();
    // React's autoFocus runs while the dialog is still hidden, which would leave focus on Close.
    const first = dialog.querySelector<HTMLElement>("[data-autofocus]");
    first?.focus();
    if (first instanceof HTMLInputElement) first.select();
    return () => dialog.close();
  }, []);
  return (
    <dialog
      ref={ref}
      className={`modal modal-${props.size ?? "medium"}`}
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        props.onClose();
      }}
    >
      <header>
        <h2 id={titleId}>{props.title}</h2>
        <button type="button" className="btn btn-quiet btn-icon" aria-label="Close" onClick={props.onClose}>
          <Icon name="close" />
        </button>
      </header>
      {props.children}
    </dialog>
  );
}

export function confirmDialog(options: {
  title: string;
  body: string;
  action: string;
  danger?: boolean;
}): Promise<true | null> {
  return openDialog<true>((close) => (
    <Modal title={options.title} size="small" onClose={() => close(null)}>
      <p className="modal-text">{options.body}</p>
      <footer>
        <button type="button" className="btn" data-autofocus={options.danger || undefined} onClick={() => close(null)}>
          Cancel
        </button>
        <button
          type="button"
          data-autofocus={!options.danger || undefined}
          className={`btn ${options.danger ? "btn-danger" : "btn-primary"}`}
          onClick={() => close(true)}
        >
          {options.action}
        </button>
      </footer>
    </Modal>
  ));
}

function Prompt(props: PromptOptions & { close: (value: string | null) => void }) {
  const [value, setValue] = useState(props.initial);
  const [error, setError] = useState<string | null>(null);
  const errorId = useId();
  const submit = (event: FormEvent) => {
    event.preventDefault();
    const problem = props.validate(value.trim());
    if (problem) setError(problem);
    else props.close(value.trim());
  };
  return (
    <Modal title={props.title} size="small" onClose={() => props.close(null)}>
      <form onSubmit={submit}>
        <label className="field">
          <span>{props.label}</span>
          <input
            data-autofocus
            value={value}
            aria-invalid={error ? true : undefined}
            aria-describedby={errorId}
            onChange={(event) => {
              setValue(event.target.value);
              setError(null);
            }}
          />
          <small id={errorId} className="field-error" role="alert">
            {error}
          </small>
        </label>
        <footer>
          <button type="button" className="btn" onClick={() => props.close(null)}>
            Cancel
          </button>
          <button className="btn btn-primary">{props.action}</button>
        </footer>
      </form>
    </Modal>
  );
}

interface PromptOptions {
  title: string;
  label: string;
  initial: string;
  action: string;
  validate: (value: string) => string | null;
}
export const promptDialog = (options: PromptOptions) =>
  openDialog<string>((close) => <Prompt {...options} close={close} />);

// ---------------------------------------------------------------- short messages

interface Notice {
  id: number;
  text: string;
  error: boolean;
}
const useNotices = create<{ notices: Notice[] }>()(() => ({ notices: [] }));
const dismiss = (id: number) => useNotices.setState((s) => ({ notices: s.notices.filter((n) => n.id !== id) }));

export function notify(text: string, error = false): void {
  const id = nextId++;
  useNotices.setState((s) => ({ notices: [...s.notices.slice(-2), { id, text, error }] }));
  setTimeout(() => dismiss(id), error ? 9000 : 3000);
}

/** Runs a user action and reports a failure in plain words. */
export async function attempt(action: () => unknown): Promise<void> {
  try {
    await action();
  } catch (error) {
    console.error(error);
    notify(error instanceof Error ? error.message : String(error), true);
  }
}

export function Notices() {
  const notices = useNotices((s) => s.notices);
  return (
    <div className="notices" aria-live="polite">
      {notices.map((n) => (
        <div key={n.id} className="notice" data-error={n.error || undefined}>
          {n.text}
          <button type="button" className="btn btn-quiet btn-icon" aria-label="Dismiss" onClick={() => dismiss(n.id)}>
            <Icon name="close" size={14} />
          </button>
        </div>
      ))}
    </div>
  );
}

// ---------------------------------------------------------------- menus

export interface MenuItem {
  label: string;
  onSelect: () => void;
  danger?: boolean;
  disabled?: boolean;
}

export function Menu(props: { items: MenuItem[]; label: string; className?: string; children: ReactNode }) {
  const [at, setAt] = useState<{ top: number; left: number } | null>(null);
  const button = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!at) return;
    list.current?.querySelector("button")?.focus();
    const close = (event: Event) => {
      if (event instanceof KeyboardEvent) {
        if (event.key !== "Escape") return;
        button.current?.focus();
      } else if (event.target instanceof Node && (list.current?.contains(event.target) || button.current?.contains(event.target))) return;
      setAt(null);
    };
    const events = ["pointerdown", "keydown", "resize"] as const;
    for (const name of events) window.addEventListener(name, close, true);
    return () => events.forEach((name) => window.removeEventListener(name, close, true));
  }, [at]);

  const toggle = () => {
    if (at) return setAt(null);
    const box = button.current!.getBoundingClientRect();
    const height = props.items.length * 36 + 12;
    setAt({
      top: box.bottom + height > window.innerHeight ? box.top - height : box.bottom + 4,
      left: Math.min(box.left, window.innerWidth - 230),
    });
  };
  const onArrows = (event: React.KeyboardEvent) => {
    const step = event.key === "ArrowDown" ? 1 : event.key === "ArrowUp" ? -1 : 0;
    if (!step) return;
    event.preventDefault();
    event.stopPropagation();
    const buttons = [...list.current!.querySelectorAll<HTMLButtonElement>("button:enabled")];
    const index = buttons.indexOf(document.activeElement as HTMLButtonElement);
    buttons[(index + step + buttons.length) % buttons.length]?.focus();
  };

  return (
    <>
      <button
        ref={button}
        type="button"
        className={props.className ?? "btn btn-quiet"}
        aria-haspopup="menu"
        aria-expanded={!!at}
        aria-label={props.label}
        title={props.label}
        onClick={toggle}
      >
        {props.children}
      </button>
      {at && (
        <div ref={list} className="menu" role="menu" style={at} onKeyDown={onArrows}>
          {props.items.map((item) => (
            <button
              key={item.label}
              type="button"
              role="menuitem"
              disabled={item.disabled}
              data-danger={item.danger || undefined}
              onClick={() => {
                setAt(null);
                item.onSelect();
              }}
            >
              {item.label}
            </button>
          ))}
        </div>
      )}
    </>
  );
}
