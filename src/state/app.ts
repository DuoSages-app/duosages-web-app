// DuoSages Web — the composition root: collections, sync, and who owns the device.

import { authState, startAuth } from "../cloud/auth";
import { watchChanges } from "../cloud/changeFeed";
import { createMirrors } from "../cloud/mirrors";
import { userOf } from "../cloud/types";
import {
  adoptSettings,
  defaultSettings,
  emptyAttunement,
  emptyProfile,
  type Attunement,
  type DailyRecord,
  type Profile,
  type SavedReading,
  type Settings,
  type Thread,
} from "../domain/models";
import { KeyedCollection, SingleCollection } from "../store/collection";
import { idbSyncMeta } from "../store/meta";
import { SyncEngine } from "../sync/engine";
import { startEntitlement } from "./entitlement";
import { checkIn } from "../cloud/account";
import {
  AttunementMerger,
  DailyMerger,
  ProfileMerger,
  ReadingMerger,
  SettingsMerger,
  ThreadMerger,
} from "../sync/mergers";

const requestSync = () => engine.request("localChange");

export const readings = new KeyedCollection<SavedReading>("readings", requestSync);
export const threads = new KeyedCollection<Thread>("threads", requestSync);
export const daily = new KeyedCollection<DailyRecord>("daily_draws", requestSync);
export const settings = new SingleCollection<Settings>("app_settings", defaultSettings, requestSync, adoptSettings);
export const profile = new SingleCollection<Profile>("profiles", emptyProfile, requestSync);
export const attunement = new SingleCollection<Attunement>("attunements", emptyAttunement, requestSync);

export const mirrors = createMirrors(() => userOf(authState.get())?.email ?? "");

// Same order as the phones: profile first, so a new device knows its owner's name soonest.
export const engine = new SyncEngine({
  authState,
  meta: idbSyncMeta,
  watch: watchChanges,
  collections: [
    { local: profile, remote: mirrors.profile, merger: ProfileMerger },
    { local: settings, remote: mirrors.settings, merger: SettingsMerger },
    { local: readings, remote: mirrors.readings, merger: ReadingMerger },
    { local: threads, remote: mirrors.threads, merger: ThreadMerger },
    { local: daily, remote: mirrors.daily, merger: DailyMerger },
    { local: attunement, remote: mirrors.attunement, merger: AttunementMerger },
  ],
});

let booted: Promise<void> | null = null;

/** Opens the local database, restores the session, starts sync. Idempotent. */
export function boot(): Promise<void> {
  booted ??= (async () => {
    startAuth();
    await Promise.all([readings.load(), threads.load(), daily.load(), settings.load(), profile.load(), attunement.load()]);
    engine.start();
    startEntitlement();
    // Names this browser in the account's devices list ("Chrome on macOS"), once a session.
    const announce = () => {
      const user = userOf(authState.get());
      if (user) void checkIn(user.id);
    };
    authState.subscribe(announce);
    announce();
  })();
  return booted;
}
