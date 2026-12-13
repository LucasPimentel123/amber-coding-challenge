import { MIN_ROUNDS, type NegotiationState } from "../types/negotiation";
import { BASELINE_SUPPLIER, type Supplier } from "./supplier-profiles";

export interface BrandDecision {
  round: number;
  available: Supplier[];
  canFinish: boolean;
}

export function nextAction({
  currentRound,
  maxRounds,
  suppliers,
  turns,
  finishJustification,
}: Pick<
  NegotiationState,
  "currentRound" | "maxRounds" | "suppliers" | "turns" | "finishJustification"
>) {
  if (finishJustification) return { kind: "recommend" } as const;
  const pending = turns.find((turn) => turn.reply === null);
  if (pending) return { kind: "supplier", turn: pending } as const;

  const participants = suppliers.map(({ supplier }) => supplier);
  const remaining = participants.filter(
    (supplier) =>
      !(currentRound === 1 && supplier === BASELINE_SUPPLIER) &&
      !turns.some((turn) => turn.round === currentRound && turn.supplier === supplier),
  );
  const complete = remaining.length === 0;
  if (complete && currentRound >= maxRounds) return { kind: "recommend" } as const;
  return {
    kind: "brand",
    round: complete ? currentRound + 1 : currentRound,
    available: complete ? participants : remaining,
    canFinish: complete && currentRound >= MIN_ROUNDS,
  } as const;
}
