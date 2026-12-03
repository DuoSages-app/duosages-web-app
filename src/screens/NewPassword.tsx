// DuoSages Web — choose a new password after a reset link (the twin of NewPasswordScreen.kt).
//
// "Not now" is allowed: they stay signed in and the old password simply stays.

import { useState, type FormEvent } from "react";
import { passwordRecovery, updatePassword } from "../cloud/auth";
import { Body, Button, Display, Field, QuietAction } from "../ui/components/ui";
import s from "./launch.module.css";

const MIN_NEW_PASSWORD = 6;

export default function NewPassword() {
  const [password, setPassword] = useState("");
  const [again, setAgain] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const mismatch = again.length > 0 && again !== password;
  const valid = password.length >= MIN_NEW_PASSWORD && again === password;

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!valid || busy) return;
    setBusy(true);
    setError(null);
    const r = await updatePassword(password);
    setBusy(false);
    if (!r.ok) setError(r.error.message);
  }

  return (
    <main className={s.screen}>
      <div className={s.column}>
        <header className={s.topBar}>
          <p className={s.brand}>DuoSages</p>
          <QuietAction onClick={() => passwordRecovery.set(false)}>Not now</QuietAction>
        </header>
        <form className={`${s.stack} ds-enter`} style={{ paddingTop: 24 }} onSubmit={submit} noValidate>
          <Display size={26}>Choose a new password</Display>
          <Body size={16}>You're signed in from the reset link. Pick the password you'll use next time.</Body>
          {/* Hidden username so password managers file the new password under the right account. */}
          <input type="text" name="username" autoComplete="username" hidden readOnly />
          <Field
            label="New password"
            type="password"
            autoComplete="new-password"
            hint={`At least ${MIN_NEW_PASSWORD} characters`}
            value={password}
            onValue={setPassword}
            autoFocus
          />
          <Field
            label="Again"
            type="password"
            autoComplete="new-password"
            hint="The same once more"
            value={again}
            onValue={setAgain}
            error={error ?? (mismatch ? "The two don't match yet." : null)}
          />
          <Button type="submit" block busy={busy} disabled={!valid}>
            Save password
          </Button>
        </form>
      </div>
    </main>
  );
}
