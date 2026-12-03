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
  // On a phone-width screen the dialog is a bottom sheet (AppBottomSheet.kt): pulled down
  // past a third of its height, or flicked, it closes.
  const drag = useRef<{ y0: number; t0: number; dy: number } | null>(null);
  const onHandleDown = (e: React.PointerEvent) => {
    const d = ref.current;
    if (!d || !matchMedia("(max-width: 600px)").matches) return;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    drag.current = { y0: e.clientY, t0: e.timeStamp, dy: 0 };
    d.style.transition = "none";
  };
  const onHandleMove = (e: React.PointerEvent) => {
    const g = drag.current;
    const d = ref.current;
    if (!g || !d) return;
    g.dy = Math.max(0, e.clientY - g.y0);
    d.style.transform = `translate3d(0, ${g.dy}px, 0)`;
  };
  const onHandleUp = (e: React.PointerEvent) => {
    const g = drag.current;
    const d = ref.current;
    drag.current = null;
    if (!g || !d) return;
    const v = g.dy / Math.max(1, e.timeStamp - g.t0);
    d.style.transition = "transform 280ms cubic-bezier(0.2, 0, 0, 1)";
    if (g.dy > d.offsetHeight / 3 || v > 0.9) {
      d.style.transform = "translate3d(0, 100%, 0)";
      window.setTimeout(() => {
        d.style.transform = "";
        d.style.transition = "";
        props.onClose();
      }, 240);
    } else d.style.transform = "";
  };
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
      {props.open ? (
        <>
          <div className={s.sheetHandle} onPointerDown={onHandleDown} onPointerMove={onHandleMove} onPointerUp={onHandleUp} onPointerCancel={onHandleUp} aria-hidden>
            <span />
          </div>
          <div className={s.dialogBody}>{props.children}</div>
        </>
      ) : null}
    </dialog>
  );
}

export function DialogActions({ children }: { children: ReactNode }) {
  return <div className={s.dialogActions}>{children}</div>;
}
