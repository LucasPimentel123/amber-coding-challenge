import type { Basket, CapacityChange, NegotiationState, Turn } from "../types/negotiation";

const reduction = { supplier: 2, round: 2, capacityPercent: 60 };
export const INSUFFICIENT_CAPACITY = "insufficient_capacity";

function units({ lines }: Basket) {
  return lines.reduce((sum, line) => sum + line.quantity, 0);
}

export function orderCapacity({
  baseline,
  capacityPercent,
}: {
  baseline: Basket;
  capacityPercent: number;
}) {
  const requestedUnits = units(baseline);
  const maxUnits = Math.floor((requestedUnits * capacityPercent) / 100);
  return { capacityPercent, requestedUnits, maxUnits };
}

export function capacityForTurn({ state, turn }: { state: NegotiationState; turn: Turn }) {
  const { supplier, round } = turn;
  const participant = state.suppliers.find((item) => item.supplier === supplier);
  if (!participant) throw new Error("Missing negotiation participant");
  const isReductionTurn =
    supplier === reduction.supplier && round === reduction.round && !participant.capacityChangedAt;
  const capacityPercent = isReductionTurn ? reduction.capacityPercent : participant.capacityPercent;
  const capacity = orderCapacity({ baseline: state.baseline, capacityPercent });
  let capacityChange: CapacityChange | undefined;
  if (isReductionTurn) {
    const incompatibleOfferIds = state.turns
      .filter((item) => item.supplier === supplier && item.round < round)
      .flatMap(({ reply }) =>
        reply && units(reply.offer) > capacity.maxUnits ? [reply.offerId] : [],
      );
    capacityChange = { capacityPercent, incompatibleOfferIds };
  }
  return { capacity, capacityChange };
}
