// Development only (imported behind import.meta.env.DEV, so never in a production build).
// Lets the ritual and the reading screen be walked in the browser without an account and
// without calling the real oracle. Nothing here writes to the journal or the database.

import { generation, session, startSession } from "./state/reading";
import { emptySynthesis } from "./domain/synthesis";

const sample = {
  ...emptySynthesis(),
  answer:
    "Yes, but not yet. The cards show the ground is ready while the timing is still turning. Wait for the second sign before you commit, and use the waiting to say plainly what you want.",
  keyInsights: [
    { title: "The opening is real", body: "The Star in the first place says the hope behind the question is well founded." },
    { title: "The pace is not yours alone", body: "Hexagram 5 counsels waiting with confidence, not waiting in doubt." },
  ],
  takeaway: "Hold the intention steady and let the situation come to you.",
  keepInMind: "Patience here is a choice you make, not something done to you.",
  practice: "Each morning this week, write one sentence about what you are waiting for and why.",
  reading:
    "The reading opens on hope. The first card speaks to what you already sense: that this is a real opening. The second shows the work ahead, and the third how it may resolve. Across all three, the message is consistent. The I Ching agrees: Waiting, with lines that move toward clarity. Together they ask for steadiness rather than force.",
  tarot: "The Star speaks of renewal.\n\nThe Chariot asks for direction.\n\nTogether they move from hope to will.",
  iching: "Hexagram 5, Waiting, describes clouds rising to heaven: nourishment is coming, but not yet.",
  convergence: "Both systems point to timing as the real question, not worthiness.",
  trajectory: "Watch for an offer that arrives without your pushing for it.",
  explore: ["What would help me wait well?", "What am I afraid will happen if I act now?"],
};

declare global {
  interface Window {
    __duosages?: unknown;
  }
}

window.__duosages = {
  startSession,
  session,
  /** Pretend the oracle answered the cast on screen. */
  answer(delayMs = 1500) {
    setTimeout(() => {
      if (session.get()?.casting) generation.set({ kind: "success", synthesis: sample });
    }, delayMs);
  },
};
