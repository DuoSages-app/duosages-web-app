// DuoSages Web — the small set of shared pieces every screen is built from.

import {
  useEffect,
  useId,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type InputHTMLAttributes,
  type ReactNode,
} from "react";
import s from "./ui.module.css";

const cx = (...names: (string | false | null | undefined)[]) => names.filter(Boolean).join(" ");

export function Display(props: { children: ReactNode; size?: number; bold?: boolean; as?: "h1" | "h2" | "h3" | "p"; id?: string }) {
  const Tag = props.as ?? "h1";
  return (
    <Tag id={props.id} className={cx(s.display, props.bold && s.displayBold)} style={{ fontSize: props.size ?? 30 }}>
      {props.children}
    </Tag>
  );
}

export function Label(props: { children: ReactNode; color?: string }) {
  return (
    <p className={s.label} style={props.color ? { color: props.color } : undefined}>
      {props.children}
    </p>
  );
}

export function Body(props: { children: ReactNode; size?: number }) {
  return (
    <p className={s.body} style={props.size ? { fontSize: props.size } : undefined}>
      {props.children}
    </p>
  );
}

export function Muted(props: { children: ReactNode; center?: boolean }) {
  return (
    <p className={s.muted} style={props.center ? { textAlign: "center" } : undefined}>
      {props.children}
    </p>
  );
}

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "primary" | "gold" | "outline";
  block?: boolean;
  busy?: boolean;
};

export function Button({ variant = "primary", block, busy, children, className, disabled, ...rest }: ButtonProps) {
  return (
    <button
      type="button"
      {...rest}
      disabled={disabled || busy}
      aria-busy={busy || undefined}
      className={cx(s.button, s[variant], block && s.block, className)}
    >
      {busy ? <span className={s.spinner} aria-hidden /> : null}
      {children}
    </button>
  );
}

export function QuietAction({ children, className, ...rest }: ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button type="button" {...rest} className={cx(s.quiet, className)}>
      {children}
    </button>
  );
}

type FieldProps = Omit<InputHTMLAttributes<HTMLInputElement>, "onChange"> & {
  label: string;
  value: string;
  onValue: (v: string) => void;
  error?: string | null;
  hint?: string;
};

export function Field({ label, value, onValue, error, hint, type = "text", ...rest }: FieldProps) {
  const id = useId();
  const [revealed, setRevealed] = useState(false);
  const isPassword = type === "password";
  const input = (
    <input
      id={id}
      className={s.input}
      type={isPassword && revealed ? "text" : type}
      value={value}
      placeholder={hint}
      onChange={(e) => onValue(e.target.value)}
      aria-invalid={error ? true : undefined}
      aria-describedby={error ? `${id}-err` : undefined}
      {...rest}
    />
  );
  return (
    <div className={s.field}>
      <label className={s.fieldLabel} htmlFor={id}>
        {label}
      </label>
      {isPassword ? (
        <div className={s.passwordWrap}>
          {input}
          <button
            type="button"
            className={s.reveal}
            onClick={() => setRevealed((r) => !r)}
            aria-label={revealed ? "Hide password" : "Show password"}
            aria-pressed={revealed}
          >
            {revealed ? "Hide" : "Show"}
          </button>
        </div>
      ) : (
        input
      )}
      {error ? (
        <p id={`${id}-err`} className={s.error} role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}

export function ChipCloud(props: { options: string[]; selected: string[]; onToggle: (o: string) => void; labelledBy?: string }) {
  return (
    <div className={s.chips} role="group" aria-labelledby={props.labelledBy}>
      {props.options.map((o) => (
        <button
          key={o}
          type="button"
          className={s.chip}
          aria-pressed={props.selected.includes(o)}
          onClick={() => props.onToggle(o)}
        >
          {o}
        </button>
      ))}
    </div>
  );
}

export function PageDots(props: { count: number; current: number }) {
  return (
    <div className={s.dots} aria-hidden>
      {Array.from({ length: props.count }, (_, i) => (
        <span key={i} className={cx(s.dot, i === props.current && s.dotActive)} />
      ))}
    </div>
  );
}

export function Spinner() {
  return <span className={s.spinner} role="status" aria-label="Loading" />;
}

export function Banner(props: { children: ReactNode; tone?: "info" | "error" }) {
  return (
    <div className={cx(s.banner, props.tone === "error" && s.bannerError)} role={props.tone === "error" ? "alert" : "status"}>
      {props.children}
    </div>
  );
}

/** A modal built on <dialog>: real focus trap, Esc to close, background made inert. */
export function Dialog(props: { open: boolean; onClose: () => void; labelledBy: string; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  // Closing because `open` went false is not the person dismissing it. Without this, one
  // dialog handing over to the next (a warning, then its confirmation) reports a dismissal
  // as it closes, and the shared state it resets closes the next one too.
  const closingFromProps = useRef(false);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (props.open && !d.open) d.showModal();
    if (!props.open && d.open) {
      closingFromProps.current = true;
      d.close();
    }
  }, [props.open]);
  return (
    <dialog
      ref={ref}
      className={s.dialog}
      aria-labelledby={props.labelledBy}
      onClose={() => {
        if (closingFromProps.current) closingFromProps.current = false;
        else props.onClose();
      }}
      onClick={(e) => e.target === ref.current && props.onClose()}
    >
      {props.open ? <div className={s.dialogBody}>{props.children}</div> : null}
    </dialog>
  );
}

export function DialogActions({ children }: { children: ReactNode }) {
  return <div className={s.dialogActions}>{children}</div>;
}
