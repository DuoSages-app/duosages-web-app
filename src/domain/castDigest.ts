// castDigest (CastDigest.kt): a reading's cast in one paragraph, for the Sages to recall
// in conversation. The line texts are DuoSages' own, loaded with the reference data.

import type { SavedReading } from "./models";
import type { DrawnCard } from "../data/tarot";
import type { HexagramCast } from "../data/iching";
import { classical } from "../data/classicalReading";
import { hexagramReference } from "../data/reference/symbolReference";

export async function castDigest(r: SavedReading): Promise<string> {
  const cards = Array.isArray(r.payload.cards) ? (r.payload.cards as unknown as DrawnCard[]) : [];
  const hex = r.payload.hexagram && typeof r.payload.hexagram === "object" ? (r.payload.hexagram as unknown as HexagramCast) : null;
  if (!cards.length && !hex) return "";
  let out = "";
  if (cards.length) {
    out += "Cards: ";
    out += cards
      .map((c) => {
        const where = c.position.trim() ? `${c.position.trim()}: ` : "";
        return `${where}${c.name}${c.reversed ? ", reversed" : ""}`;
      })
      .join("; ");
    out += ".";
  }
  if (hex) {
    const cast = classical(hex);
    if (out) out += " ";
    out += `Hexagram ${cast.primaryNumber}, ${cast.primaryName}`;
    const moving = cast.movingPositions;
    if (!moving.length) {
      out += ", no lines moving.";
    } else {
      out += `, line${moving.length === 1 ? "" : "s"} ${moving.join(", ")} moving`;
      if (cast.resultingNumber !== null) out += `, becoming Hexagram ${cast.resultingNumber}, ${cast.resultingName}`;
      out += ".";
      const ref = await hexagramReference(cast.primaryNumber).catch(() => undefined);
      if (ref) {
        const allSix = ref.allLinesChanging?.trim() ? ref.allLinesChanging : null;
        if (moving.length === 6 && allSix) {
          out += ` All six lines moving, in DuoSages' words: ${allSix}`;
        } else {
          for (const pos of moving) {
            const line = ref.lines[pos - 1];
            if (line) out += ` Line ${pos}, in DuoSages' words: ${line}`;
          }
        }
      }
    }
  }
  return out;
}
