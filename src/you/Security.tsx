// DuoSages Web — Account & security (AccountSecurityScreen.kt): the devices signed in, the
// recent sign-ins, signing them out, and deleting the account.

import { useEffect, useId, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { authState } from "../cloud/auth";
import { userOf } from "../cloud/types";
import { deleteConfirmation, security, signOutDevice, signOutOtherDevices, type SignedInDevice, type SignInRecord } from "../cloud/account";
import { deleteAccount } from "../state/data";
import { entitlement, isPlus } from "../state/entitlement";
import { useObservable } from "../state/observable";
import { Button, Dialog, DialogActions, Display, Muted, Spinner } from "../ui/components/ui";
import { SubPage, relative, when } from "./SubPage";
import y from "./you.module.css";
import s from "./more.module.css";

const HISTORY_PREVIEW = 5;

type Load = { kind: "loading" } | { kind: "failed"; message: string } | { kind: "ready"; devices: SignedInDevice[]; history: SignInRecord[] };

const label = (d: { name: string | null }) => d.name ?? "A device";

export default function SecurityPage() {
  const navigate = useNavigate();
  const user = useObservable(authState, userOf);
  const plus = useObservable(entitlement, isPlus);
  const [load, setLoad] = useState<Load>({ kind: "loading" });
  const [showAll, setShowAll] = useState(false);
  const [target, setTarget] = useState<null | { device: SignedInDevice } | "others">(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<null | "warn" | "confirm">(null);

  const refresh = async () => {
    const r = await security();
    setLoad(r.ok ? { kind: "ready", ...r.value } : { kind: "failed", message: "Couldn't load your devices." });
  };
  useEffect(() => void refresh(), []);

  if (!user) {
    return (
      <SubPage title="Account & security">
        <Muted>Sign in to see the devices on your account.</Muted>
      </SubPage>
    );
  }

  const confirmTitle = "security-signout-title";
  const devices = load.kind === "ready" ? load.devices : [];
  const others = devices.filter((d) => !d.isCurrent);
  const history = load.kind === "ready" ? load.history : [];

  const signOut = async () => {
    if (!target) return;
    setBusy(true);
    setProblem(null);
    const r = target === "others" ? await signOutOtherDevices() : await signOutDevice(target.device.sessionId);
    setBusy(false);
    if (!r.ok) return setProblem("That didn't work. Try again.");
    setTarget(null);
    void refresh();
  };

  return (
    <SubPage title="Account & security">
      <Muted>Signed in as {user.email}</Muted>

      {load.kind === "loading" ? (
        <div className={s.center}>
          <Spinner />
          <Muted>Loading your devices…</Muted>
        </div>
      ) : load.kind === "failed" ? (
        <div className={s.center}>
          <Muted>{load.message}</Muted>
          <Button variant="outline" onClick={() => (setLoad({ kind: "loading" }), void refresh())}>
            Try again
          </Button>
        </div>
      ) : (
        <>
          <p className={s.groupLabel}>Signed in now</p>
          <div className={s.group}>
            {devices.length === 0 ? (
              <div className={y.row}>
                <span className={y.rowText}>
                  <span className={y.rowTitle}>This device</span>
                  <span className={y.rowSub}>Nothing else is signed in</span>
                </span>
              </div>
            ) : (
              devices.map((d) => <DeviceRow key={d.sessionId} d={d} onSignOut={() => setTarget({ device: d })} />)
            )}
            {others.length > 0 ? (
              <button className={y.row} onClick={() => setTarget("others")}>
                <span className={y.rowText}>
                  <span className={`${y.rowTitle} ${s.danger}`}>Sign out of all other devices</span>
                  <span className={y.rowSub}>Everywhere except this browser</span>
                </span>
              </button>
            ) : null}
          </div>
          <p className={s.note}>Don't recognise a device? Sign it out, then reset your password from the sign-in screen.</p>

          {history.length > 0 ? (
            <>
              <p className={s.groupLabel}>Recent sign-ins</p>
              <div className={s.group}>
                {(showAll ? history : history.slice(0, HISTORY_PREVIEW)).map((h, i) => (
                  <div key={`${h.sessionId}-${i}`} className={y.row}>
                    <span className={y.rowText}>
                      <span className={y.rowTitle}>{label(h)}</span>
                      <span className={y.rowSub}>
                        {[h.platform, h.at ? when(h.at, true) : null, h.active ? "Still signed in" : "Signed out"].filter(Boolean).join(" · ")}
                      </span>
                    </span>
                  </div>
                ))}
                {!showAll && history.length > HISTORY_PREVIEW ? (
                  <button className={y.row} onClick={() => setShowAll(true)}>
                    <span className={y.rowText}>
                      <span className={y.rowTitle}>Show all {history.length}</span>
                    </span>
                  </button>
                ) : null}
              </div>
              <p className={s.note}>Sign-ins from the last six months.</p>
            </>
          ) : null}
        </>
      )}

      <div className={s.group} style={{ marginTop: 18 }}>
        <button className={y.row} onClick={() => void navigate({ to: "/you/support", search: { new: "account" } })}>
          <span className={y.rowText}>
            <span className={y.rowTitle}>Something looks wrong?</span>
            <span className={y.rowSub}>Tell us and we'll help secure your account</span>
          </span>
        </button>
        <button className={y.row} onClick={() => setDeleting("warn")}>
          <span className={y.rowText}>
            <span className={`${y.rowTitle} ${s.danger}`}>Delete my account</span>
            <span className={y.rowSub}>Your account and everything in it, on every device. Permanent.</span>
          </span>
        </button>
      </div>

      <Dialog open={target !== null} onClose={() => !busy && setTarget(null)} labelledBy={confirmTitle}>
        <Display size={22} as="h2" id={confirmTitle}>
          {target === "others" ? "Sign out of all other devices?" : target ? `Sign out ${label(target.device)}?` : ""}
        </Display>
        <Muted>
          {target === "others"
            ? "Every device except this one will need your password to get back in."
            : "It will need your password to get back in. Anything it hasn't synced yet stays on it."}
        </Muted>
        {problem ? <p className={`${s.note} ${s.danger}`}>{problem}</p> : null}
        <DialogActions>
          <Button variant="outline" onClick={() => setTarget(null)} disabled={busy}>
            Cancel
          </Button>
          <Button onClick={() => void signOut()} busy={busy}>
            {busy ? "Signing out…" : "Sign out"}
          </Button>
        </DialogActions>
      </Dialog>

      <DeleteDialogs step={deleting} plus={plus} email={user.email ?? ""} onStep={setDeleting} onDone={() => void navigate({ to: "/", replace: true })} />
    </SubPage>
  );
}

function DeviceRow(props: { d: SignedInDevice; onSignOut: () => void }) {
  const { d } = props;
  const sub = [d.platform, d.isCurrent ? "Active now" : d.lastActiveAt ? `Last active ${relative(d.lastActiveAt)}` : null].filter(Boolean).join(" · ") || "Signed in";
  return (
    <div className={y.row}>
      <span className={y.rowText}>
        {d.isCurrent ? <span className={s.tag}>This device</span> : null}
        <span className={y.rowTitle}>{label(d)}</span>
        <span className={y.rowSub}>{sub}</span>
      </span>
      {d.isCurrent ? null : (
        <button className={s.rowAction} onClick={props.onSignOut}>
          Sign out
        </button>
      )}
    </div>
  );
}

function DeleteDialogs(props: { step: null | "warn" | "confirm"; plus: boolean; email: string; onStep: (s: null | "warn" | "confirm") => void; onDone: () => void }) {
  const warnTitle = useId();
  const confirmTitle = useId();
  const c = deleteConfirmation(props.email);
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [pasteRefused, setPasteRefused] = useState(false);
  const matches = c.matches(typed);

  useEffect(() => {
    if (props.step !== "confirm") (setTyped(""), setProblem(null), setPasteRefused(false));
  }, [props.step]);

  const go = async () => {
    setBusy(true);
    setProblem(null);
    const r = await deleteAccount();
    setBusy(false);
    if (!r.ok) return setProblem(r.error.message);
    props.onStep(null);
    props.onDone();
  };

  return (
    <>
      <Dialog open={props.step === "warn"} onClose={() => props.onStep(null)} labelledBy={warnTitle}>
        <Display size={22} as="h2" id={warnTitle}>
          Delete your account?
        </Display>
        <Muted>
          Deletes your account and everything in it, on our servers and on this device: readings, sessions, notes, what the Sages
          noticed, your profile and your reading balance. This cannot be undone.
        </Muted>
        {props.plus ? (
          <p className={`${s.note} ${s.danger}`}>
            Deleting your account does not cancel DuoSages Plus. Cancel it in the store first, or it will keep renewing.
          </p>
        ) : null}
        <DialogActions>
          <Button variant="outline" onClick={() => props.onStep(null)}>
            Cancel
          </Button>
          <Button onClick={() => props.onStep("confirm")}>Continue</Button>
        </DialogActions>
      </Dialog>

      <Dialog open={props.step === "confirm"} onClose={() => !busy && props.onStep(null)} labelledBy={confirmTitle}>
        <form
          style={{ display: "flex", flexDirection: "column", gap: 14 }}
          onSubmit={(e) => {
            e.preventDefault();
            if (matches && !busy) void go();
          }}
        >
          <Display size={22} as="h2" id={confirmTitle}>
            Confirm it's you
          </Display>
          <Muted>This is permanent. To delete your account, {c.instruction}</Muted>
          <input
            className={s.input}
            value={typed}
            placeholder={c.placeholder}
            autoComplete="off"
            autoCapitalize="off"
            spellCheck={false}
            aria-label={c.placeholder}
            onChange={(e) => setTyped(e.target.value)}
            onPaste={(e) => (e.preventDefault(), setPasteRefused(true))}
            onDrop={(e) => e.preventDefault()}
          />
          {pasteRefused ? <p className={s.note}>Pasting is turned off here. Type it out.</p> : null}
          {problem ? <p className={`${s.note} ${s.danger}`}>{problem}</p> : null}
          <DialogActions>
            <Button variant="outline" onClick={() => props.onStep(null)} disabled={busy}>
              Cancel
            </Button>
            <Button type="submit" disabled={!matches} busy={busy}>
              {busy ? "Deleting…" : "Delete my account"}
            </Button>
          </DialogActions>
        </form>
      </Dialog>
    </>
  );
}
