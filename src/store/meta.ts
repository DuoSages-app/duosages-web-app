// DuoSages Web — sync bookkeeping in IndexedDB.

import type { SyncMeta } from "../sync/engine";
import { deleteMetaPrefix, getMeta, setMeta } from "./db";

export const idbSyncMeta: SyncMeta = {
  lastUserId: async () => (await getMeta<string>("lastUserId")) ?? null,
  setLastUserId: (id) => setMeta("lastUserId", id),
  adoptPending: async () => (await getMeta<boolean>("adoptPending")) ?? false,
  setAdoptPending: (v) => setMeta("adoptPending", v),
  watermark: async (c) => (await getMeta<number>(`watermark:${c}`)) ?? null,
  setWatermark: (c, at) => setMeta(`watermark:${c}`, at),
  clearCursors: () => deleteMetaPrefix("watermark:"),
};
