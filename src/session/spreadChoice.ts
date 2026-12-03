// DuoSages Web — which spread a cast will use (SpreadChoice in SpreadChooser.kt).
//
// Settings says suggest / always ask / pinned; the Sages (or the question's own words)
// may suggest one; the seeker may pick one by hand. Two Paths needs both paths named.

import { useMemo, useSyncExternalStore } from "react";
import { DEFAULT_SPREAD_ID, spreadById, spreadPreference, type Spread, type SpreadPreference } from "../data/spreads";
import type { SpreadSuggestion } from "../domain/castCue";

const TWO_PATHS = "two_paths";

interface State {
  suggestion: SpreadSuggestion | null;
  manual: string | null;
  optionA: string;
  optionB: string;
  pathsMissing: boolean;
}

export class SpreadChoice {
  private state: State = { suggestion: null, manual: null, optionA: "", optionB: "", pathsMissing: false };
  private listeners = new Set<() => void>();
  constructor(readonly preference: SpreadPreference) {}

  subscribe = (l: () => void) => {
    this.listeners.add(l);
    return () => this.listeners.delete(l);
  };
  snapshot = () => this.state;
  private set(patch: Partial<State>) {
    this.state = { ...this.state, ...patch };
    this.listeners.forEach((l) => l());
  }

  get spread(): Spread {
    const { manual, suggestion } = this.state;
    if (manual) return spreadById(manual);
    if (this.preference.kind === "Pinned") return this.preference.spread;
    if (suggestion && this.preference.kind === "Suggest") return spreadById(suggestion.spreadId);
    return spreadById(DEFAULT_SPREAD_ID);
  }
  get needsPick() {
    return this.preference.kind === "AlwaysAsk" && this.state.manual === null;
  }
  get options(): string[] | null {
    return this.spread.id === TWO_PATHS ? [this.state.optionA.trim(), this.state.optionB.trim()] : null;
  }
  get readyToCast() {
    return !this.needsPick && (this.spread.id !== TWO_PATHS || (!!this.state.optionA.trim() && !!this.state.optionB.trim()));
  }
  get lead() {
    if (this.state.manual) return "Spread";
    if (this.preference.kind === "Pinned") return "Your spread";
    if (this.preference.kind === "AlwaysAsk") return "Choose a spread";
    return "Suggested spread";
  }
  get reason(): string | null {
    if (this.state.manual) return null;
    if (this.preference.kind === "Pinned") return "The spread you chose in Settings.";
    if (this.preference.kind === "AlwaysAsk") return "You'll pick one before the draw.";
    return this.state.suggestion?.reason ?? "A clear way to explore what is happening and what you can do.";
  }

  suggest(s: SpreadSuggestion | null) {
    const before = this.state.suggestion?.options;
    const { optionA, optionB } = this.state;
    const untouched = (!optionA.trim() && !optionB.trim()) || (!!before && optionA === before[0] && optionB === before[1]);
    const patch: Partial<State> = { suggestion: s };
    if (!this.state.manual && s?.options && untouched) {
      patch.optionA = s.options[0] ?? "";
      patch.optionB = s.options[1] ?? "";
    }
    this.set(patch);
  }
  choose(id: string) {
    this.set({ manual: id, pathsMissing: false });
  }
  setOptions(a: string, b: string) {
    this.set({ optionA: a, optionB: b, pathsMissing: false });
  }
  flagPathsMissing() {
    this.set({ pathsMissing: true });
  }
}

/** One SpreadChoice per sitting; re-renders the caller when it changes. */
export function useSpreadChoice(storedDefault: string): [SpreadChoice, State] {
  const choice = useMemo(() => new SpreadChoice(spreadPreference(storedDefault)), [storedDefault]);
  const state = useSyncExternalStore(choice.subscribe, choice.snapshot, choice.snapshot);
  return [choice, state];
}
