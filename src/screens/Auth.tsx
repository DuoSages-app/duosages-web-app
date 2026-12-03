// DuoSages Web — sign in or create an account (the twin of AuthScreen.kt).
//
// A real <form> with autocomplete hints, so password managers fill and save it, and
// Enter submits. Errors come back as sentences a person can act on (see cloud/auth.ts).

import { useId, useState, type FormEvent } from "react";
import { Banner, Body, Button, Dialog, DialogActions, Display, Field, Label, Muted, QuietAction } from "../ui/components/ui";
import * as launch from "../state/launch";
import s from "./launch.module.css";

const MIN_PASSWORD = 6;
const looksLikeEmail = (v: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.trim());

function GoogleMark() {
  return (
    <svg className={s.googleMark} viewBox="0 0 48 48" aria-hidden>
      <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
      <path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
      <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z" />
      <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
    </svg>
  );
}

export default function Auth() {
  const [creating, setCreating] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState<null | "email" | "google">(null);
  const [error, setError] = useState<string | null>(null);
  const [awaiting, setAwaiting] = useState<string | null>(null);
  const [resetOpen, setResetOpen] = useState(false);
  const [resetSentTo, setResetSentTo] = useState<string | null>(null);

  const emailOk = looksLikeEmail(email);
  const passwordOk = creating ? password.length >= MIN_PASSWORD : password.length > 0;

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!emailOk || !passwordOk || busy) return;
    setBusy("email");
    setError(null);
    const address = email.trim();
    if (creating) {
      const r = await launch.signUp(address, password);
      if (!r.ok) setError(r.error.message);
      else if (r.value.kind === "awaitingConfirmation") setAwaiting(r.value.email);
      else {
        // Signed in at once: stay busy until the next screen takes over.
        await launch.settleAfterSignIn(r.value.user.id);
        return;
      }
    } else {
      const r = await launch.signIn(address, password);
      if (r.ok) {
        await launch.settleAfterSignIn(r.value.id);
        return;
      }
      setError(r.error.message);
    }
    setBusy(null);
  }

  async function google() {
    setBusy("google");
    setError(null);
    const r = await launch.signInWithGoogle();
    // On success the page navigates away to Google; only a failure lands here.
    if (!r.ok) {
      setError(r.error.message);
      setBusy(null);
    }
  }

  if (awaiting) {
    return <CheckInbox email={awaiting} onBack={() => (setAwaiting(null), setCreating(false))} />;
  }

  return (
    <main className={s.screen}>
      <div className={s.column}>
        <header className={s.topBar}>
          <p className={s.brand}>DuoSages</p>
          <QuietAction onClick={launch.skipAuth}>Not now</QuietAction>
        </header>

        <div className={`${s.stack} ds-enter`} style={{ paddingTop: 12 }}>
          <div className={s.liveMascot} aria-hidden>
            <div className={s.liveStrip} />
          </div>
          <Display size={32} bold>
            {creating ? "Create your\nprivate space" : "Sign in, or create\na free account"}
          </Display>
          <Body size={16}>
            {creating
              ? "Keep your readings, continue your sessions and come back to them whenever you like. It's free, and it's what a reading is written into."
              : "Sign in and your readings and sessions come with you."}
          </Body>

          <form className={s.stack} onSubmit={submit} noValidate>
            <Field
              label="Email"
              type="email"
              name="email"
              inputMode="email"
              autoComplete="username"
              autoCapitalize="none"
              spellCheck={false}
              hint="you@example.com"
              value={email}
              onValue={setEmail}
              required
            />
            <Field
              label="Password"
              type="password"
              name="password"
              autoComplete={creating ? "new-password" : "current-password"}
              minLength={creating ? MIN_PASSWORD : undefined}
              hint={creating ? `At least ${MIN_PASSWORD} characters` : "Enter password"}
              value={password}
              onValue={setPassword}
              required
            />
            {error ? <Banner tone="error">{error}</Banner> : null}
            <Button type="submit" block busy={busy === "email"} disabled={!emailOk || !passwordOk || busy !== null}>
              {creating ? "Create account" : "Sign in"}
            </Button>
          </form>

          <div className={s.orDivider}>OR</div>

          <Button variant="outline" block onClick={google} busy={busy === "google"} disabled={busy !== null}>
            <GoogleMark />
            Continue with Google
          </Button>

          <div className={s.row} style={{ paddingTop: 8 }}>
            <QuietAction onClick={() => (setCreating((c) => !c), setError(null))}>
              {creating ? "I have an account" : "Create one"}
            </QuietAction>
            {!creating ? <QuietAction onClick={() => setResetOpen(true)}>Forgot?</QuietAction> : null}
          </div>

          <Muted>You can look around without an account. A reading needs one, and it's free.</Muted>
        </div>
        <div className={s.spacer} />
      </div>

      <ResetDialog
        open={resetOpen}
        initialEmail={email}
        onClose={() => setResetOpen(false)}
        onSent={(to) => (setResetOpen(false), setResetSentTo(to))}
      />
      <SentDialog to={resetSentTo} onClose={() => setResetSentTo(null)} />
    </main>
  );
}

function ResetDialog(props: { open: boolean; initialEmail: string; onClose: () => void; onSent: (to: string) => void }) {
  const titleId = useId();
  const [email, setEmail] = useState(props.initialEmail);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const valid = looksLikeEmail(email);

  async function send(e: FormEvent) {
    e.preventDefault();
    if (!valid || busy) return;
    setBusy(true);
    setError(null);
    const r = await launch.sendPasswordReset(email.trim());
    setBusy(false);
    if (r.ok) props.onSent(email.trim());
    else setError(r.error.message);
  }

  return (
    <Dialog open={props.open} onClose={props.onClose} labelledBy={titleId}>
      <form className={s.stack} onSubmit={send} noValidate>
        <Display size={22} as="h2" id={titleId}>
          Reset your password
        </Display>
        <Muted>Enter the email you signed up with and we'll send you a link to choose a new password.</Muted>
        <Field label="Email" type="email" autoComplete="username" hint="you@example.com" value={email} onValue={setEmail} />
        {error ? <Banner tone="error">{error}</Banner> : null}
        <DialogActions>
          <Button variant="outline" onClick={props.onClose}>
            Cancel
          </Button>
          <Button type="submit" busy={busy} disabled={!valid}>
            Send link
          </Button>
        </DialogActions>
      </form>
    </Dialog>
  );
}

function SentDialog(props: { to: string | null; onClose: () => void }) {
  const titleId = useId();
  return (
    <Dialog open={props.to !== null} onClose={props.onClose} labelledBy={titleId}>
      <Display size={22} as="h2" id={titleId}>
        Reset link sent
      </Display>
      <Muted>
        We've emailed a link to {props.to}. Open it in this browser to choose a new password. It works for an hour. If
        it isn't there, check spam.
      </Muted>
      <DialogActions>
        <Button onClick={props.onClose}>OK</Button>
      </DialogActions>
    </Dialog>
  );
}

function CheckInbox(props: { email: string; onBack: () => void }) {
  const [state, setState] = useState<"idle" | "sending" | "sent" | string>("idle");
  async function resend() {
    setState("sending");
    const r = await launch.resendConfirmation(props.email);
    setState(r.ok ? "sent" : r.error.message);
  }
  return (
    <main className={s.screen}>
      <div className={s.column}>
        <header className={s.topBar}>
          <p className={s.brand}>DuoSages</p>
        </header>
        <div className={`${s.stack} ds-enter`} style={{ paddingTop: 24 }}>
          <Label>One more step</Label>
          <Display size={30} bold>
            Check your inbox
          </Display>
          <Body size={16}>
            We sent a confirmation link to {props.email}. Follow it, then sign in. Links expire, so send a fresh one if
            it's been a while.
          </Body>
          {state === "sent" ? <Banner>A fresh link is on its way.</Banner> : null}
          {state !== "idle" && state !== "sending" && state !== "sent" ? <Banner tone="error">{state}</Banner> : null}
          <Button variant="outline" block onClick={resend} busy={state === "sending"}>
            Send it again
          </Button>
          <div className={s.stackTight} style={{ alignItems: "flex-start", paddingTop: 8 }}>
            <QuietAction onClick={props.onBack}>I've confirmed, sign in</QuietAction>
            <QuietAction onClick={launch.skipAuth}>Continue without an account</QuietAction>
          </div>
        </div>
      </div>
    </main>
  );
}
