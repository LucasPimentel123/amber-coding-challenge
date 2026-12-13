import { MIN_ROUNDS, type NegotiationState, type Turn } from "../types/negotiation";
import { BASELINE_SUPPLIER, type Supplier } from "./supplier-profiles";

export interface BrandDecision {
  round: number;
  available: Supplier[];
  canFinish: boolean;
}

type NegotiationProgress = Pick<
  NegotiationState,
  "currentRound" | "maxRounds" | "suppliers" | "turns" | "finishJustification"
>;

type NextAction =
  | ({ kind: "brand" } & BrandDecision)
  | { kind: "supplier"; turn: Turn }
  | { kind: "recommend" };

export function nextAction(state: NegotiationProgress): NextAction {
  if (state.finishJustification) return { kind: "recommend" };

  const unansweredRequest = state.turns.find((turn) => turn.reply === null);
  if (unansweredRequest) return { kind: "supplier", turn: unansweredRequest };

  const participants = state.suppliers.map(({ supplier }) => supplier);
  const contacted = suppliersContactedThisRound(state);
  const available = participants.filter((supplier) => !contacted.has(supplier));
  if (available.length === 0) return actionAfterCompletedRound({ state, participants });

  return { kind: "brand", round: state.currentRound, available, canFinish: false };
}

function suppliersContactedThisRound({ currentRound, turns }: NegotiationProgress) {
  const contacted = new Set<Supplier>();
  if (currentRound === 1) contacted.add(BASELINE_SUPPLIER);

  for (const turn of turns) {
    if (turn.round === currentRound) contacted.add(turn.supplier);
  }

  return contacted;
}

function actionAfterCompletedRound({
  state,
  participants,
}: {
  state: NegotiationProgress;
  participants: Supplier[];
}): NextAction {
  const { currentRound, maxRounds } = state;
  if (currentRound >= maxRounds) return { kind: "recommend" };

  return {
    kind: "brand",
    round: currentRound + 1,
    available: participants,
    canFinish: currentRound >= MIN_ROUNDS,
  };
}
