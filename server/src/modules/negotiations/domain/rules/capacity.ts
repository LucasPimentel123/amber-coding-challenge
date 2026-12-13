import type {
  Basket,
  CapacityChange,
  NegotiationState,
  Participant,
  Turn,
} from "../types/negotiation";

const capacityReduction = { supplier: 2, round: 2, capacityPercent: 60 };
export const INSUFFICIENT_CAPACITY = "insufficient_capacity";

interface TurnContext {
  state: NegotiationState;
  turn: Turn;
}

export function capacityForTurn({ state, turn }: TurnContext) {
  const participant = participantForTurn({ state, turn });
  const applyReduction = shouldReduceCapacity({ participant, round: turn.round });
  const capacityPercent = applyReduction
    ? capacityReduction.capacityPercent
    : participant.capacityPercent;
  const capacity = orderCapacity({ baseline: state.baseline, capacityPercent });

  if (!applyReduction) return { capacity, capacityChange: undefined };

  const capacityChange: CapacityChange = {
    capacityPercent,
    incompatibleOfferIds: previousOfferIdsAboveLimit({ state, turn, maxUnits: capacity.maxUnits }),
  };
  return { capacity, capacityChange };
}

export function orderCapacity({
  baseline,
  capacityPercent,
}: {
  baseline: Basket;
  capacityPercent: number;
}) {
  const requestedUnits = countUnits(baseline);
  const maxUnits = Math.floor((requestedUnits * capacityPercent) / 100);
  return { capacityPercent, requestedUnits, maxUnits };
}

function participantForTurn({ state, turn }: TurnContext) {
  const participant = state.suppliers.find((item) => item.supplier === turn.supplier);
  if (!participant) throw new Error("Missing negotiation participant");
  return participant;
}

function shouldReduceCapacity({ participant, round }: { participant: Participant; round: number }) {
  if (participant.capacityChangedAt) return false;
  return participant.supplier === capacityReduction.supplier && round === capacityReduction.round;
}

function previousOfferIdsAboveLimit({ state, turn, maxUnits }: TurnContext & { maxUnits: number }) {
  const offerIds: string[] = [];
  for (const { supplier, round, reply } of state.turns) {
    if (supplier !== turn.supplier) continue;
    if (round >= turn.round || !reply) continue;
    if (countUnits(reply.offer) > maxUnits) offerIds.push(reply.offerId);
  }
  return offerIds;
}

function countUnits({ lines }: Basket) {
  return lines.reduce((sum, line) => sum + line.quantity, 0);
}
