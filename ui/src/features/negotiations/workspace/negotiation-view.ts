import { formatMoney, supplierName } from "@/features/negotiations/format";
import {
  type Basket,
  isInProgress,
  type Negotiation,
  type Supplier,
  type Turn,
  type Workspace,
} from "@/features/negotiations/negotiations.queries";

export const BASELINE_SUPPLIER = 1 satisfies Supplier;
const MIN_HISTORY_ROUNDS = 2;

export type Tone = "muted" | "success" | "danger" | "warning" | "ai";

export interface Chip {
  label: string;
  tone: Tone;
}

export interface OfferStep {
  id: string;
  round: number;
  coverage: "baseline" | "full" | "partial";
  currency: string;
  total: string;
  leadTime: string | null;
  paymentTerms: string | null;
  units: number;
  baselineUnits: number;
  deltaPercent: number | null;
}

export interface TurnView {
  id: string;
  strategy: string;
  message: string;
  reply: { message: string; offer: OfferStep } | null;
  pending: "replying" | "stopped" | null;
}

export interface RoundView {
  round: number;
  baseline: OfferStep | null;
  turn: TurnView | null;
}

export type Verdict =
  | { kind: "recommended"; offer: OfferStep }
  | { kind: "rejected"; reasons: string[]; explanation: string | null };

export interface SupplierView {
  supplier: Supplier;
  name: string;
  qualityRating: number;
  chip: Chip;
  history: { round: number; offer: OfferStep | null }[];
  rounds: RoundView[];
  verdict: Verdict | null;
  messageCount: number;
}

export type PhaseState = "done" | "active" | "stopped" | "todo" | "skipped";

export interface Phase {
  label: string;
  state: PhaseState;
}

export interface RecommendationView {
  winner: { supplier: Supplier; offer: OfferStep } | null;
  justification: string;
  stopReason: string;
  constraints: string[];
  rejected: { supplier: Supplier; reasons: string[]; explanation: string | null }[];
}

const REASON_LABELS: Record<string, string> = {
  insufficient_capacity: "Can’t supply the full order",
  incomplete_basket: "Doesn’t cover the full order",
  currency_mismatch: "Quoted in another currency",
  deadline_not_met: "Misses your deadline",
  over_budget: "Above your budget",
  upfront_payment_too_high: "Upfront payment too high",
  unknown_upfront_payment: "Upfront payment unclear",
  quality_too_low: "Quality rating too low",
};

const FAILURE_REASONS: Record<string, string> = {
  not_configured: "The AI service is not configured.",
  unavailable: "The AI service was unavailable.",
  incomplete: "An agent returned an answer that could not be used.",
  refused: "An agent returned an answer that could not be used.",
  invalid_output: "An agent returned an answer that could not be used.",
};
const UNKNOWN_FAILURE = "Something went wrong while running the negotiation.";

export function basketUnits({ lines }: Pick<Basket, "lines">) {
  return lines.reduce((sum, line) => sum + line.quantity, 0);
}

export function supplierViews(workspace: Workspace): SupplierView[] {
  return workspace.suppliers.map(({ supplier, qualityRating }) => {
    const rounds = supplierRounds({ workspace, supplier });
    const verdict = supplierVerdict({ workspace, supplier });
    return {
      supplier,
      name: supplierName(supplier),
      qualityRating,
      chip: supplierChip({ workspace, supplier, rounds, verdict }),
      history: offerHistory({ workspace, rounds }),
      rounds,
      verdict,
      messageCount: countMessages(rounds) + (verdict ? 1 : 0),
    };
  });
}

function supplierRounds({
  workspace,
  supplier,
}: {
  workspace: Workspace;
  supplier: Supplier;
}): RoundView[] {
  const { negotiation, baseline } = workspace;
  const rounds = supplierTurns({ negotiation, supplier }).map((turn) => ({
    round: turn.round,
    baseline: null,
    turn: turnView({ turn, baseline, isStopped: negotiation?.status === "failed" }),
  }));
  if (supplier !== BASELINE_SUPPLIER) return rounds;
  return [{ round: 1, baseline: baselineStep(baseline), turn: null }, ...rounds];
}

function supplierTurns({
  negotiation,
  supplier,
}: {
  negotiation: Negotiation | null;
  supplier: Supplier;
}) {
  return (negotiation?.turns ?? []).filter((turn) => turn.supplier === supplier);
}

function turnView({
  turn,
  baseline,
  isStopped,
}: {
  turn: Turn;
  baseline: Basket;
  isStopped: boolean;
}): TurnView {
  const { id, strategy, message, reply } = turn;
  if (!reply) {
    return { id, strategy, message, reply: null, pending: isStopped ? "stopped" : "replying" };
  }
  return {
    id,
    strategy,
    message,
    reply: { message: reply.message, offer: replyStep({ turn, reply, baseline }) },
    pending: null,
  };
}

function baselineStep(baseline: Basket): OfferStep {
  const units = basketUnits(baseline);
  return {
    id: "baseline",
    round: 1,
    coverage: "baseline",
    currency: baseline.currency,
    total: baseline.total,
    leadTime: baseline.leadTime,
    paymentTerms: baseline.paymentTerms,
    units,
    baselineUnits: units,
    deltaPercent: null,
  };
}

function replyStep({
  turn,
  reply,
  baseline,
}: {
  turn: Turn;
  reply: NonNullable<Turn["reply"]>;
  baseline: Basket;
}): OfferStep {
  const { offer } = reply;
  const baselineUnits = basketUnits(baseline);
  const units = basketUnits(offer);
  const isPartial = units < baselineUnits;
  return {
    id: reply.offerId,
    round: turn.round,
    coverage: isPartial ? "partial" : "full",
    currency: offer.currency,
    total: offer.total,
    leadTime: offer.leadTime,
    paymentTerms: offer.paymentTerms,
    units,
    baselineUnits,
    deltaPercent: isPartial ? null : deltaFromBaseline({ offer, baseline }),
  };
}

function deltaFromBaseline({
  offer,
  baseline,
}: {
  offer: Pick<Basket, "currency" | "total">;
  baseline: Basket;
}) {
  const baselineTotal = Number(baseline.total);
  if (offer.currency !== baseline.currency || baselineTotal === 0) return null;
  return ((Number(offer.total) - baselineTotal) / baselineTotal) * 100;
}

function roundOffer({ baseline, turn }: RoundView) {
  return baseline ?? turn?.reply?.offer ?? null;
}

function offerHistory({ workspace, rounds }: { workspace: Workspace; rounds: RoundView[] }) {
  const roundCount = Math.max(MIN_HISTORY_ROUNDS, workspace.negotiation?.currentRound ?? 1);
  return Array.from({ length: roundCount }, (_, index) => {
    const round = index + 1;
    const played = rounds.find((candidate) => candidate.round === round);
    return { round, offer: played ? roundOffer(played) : null };
  });
}

function countMessages(rounds: RoundView[]) {
  return rounds.reduce((count, { turn }) => count + (turn ? 1 : 0) + (turn?.reply ? 1 : 0), 0);
}

function supplierVerdict({
  workspace,
  supplier,
}: {
  workspace: Workspace;
  supplier: Supplier;
}): Verdict | null {
  const { negotiation, baseline } = workspace;
  if (negotiation?.status !== "completed" || !negotiation.recommendation) return null;
  const turn = supplierTurns({ negotiation, supplier }).at(-1);
  if (!turn?.reply) return null;

  const { recommendedOfferId, alternatives } = negotiation.recommendation;
  const { reply } = turn;
  if (reply.offerId === recommendedOfferId) {
    return { kind: "recommended", offer: replyStep({ turn, reply, baseline }) };
  }
  return {
    kind: "rejected",
    reasons: reply.offer.ineligibilityReasons.flatMap((reason) => REASON_LABELS[reason] ?? []),
    explanation:
      alternatives.find((alternative) => alternative.offerId === reply.offerId)?.explanation ??
      null,
  };
}

function supplierChip({
  workspace,
  supplier,
  rounds,
  verdict,
}: {
  workspace: Workspace;
  supplier: Supplier;
  rounds: RoundView[];
  verdict: Verdict | null;
}): Chip {
  if (verdict?.kind === "recommended") return { label: "Recommended", tone: "success" };
  if (verdict?.kind === "rejected") {
    return verdict.reasons.length > 0
      ? { label: "Not eligible", tone: "danger" }
      : { label: "Not selected", tone: "muted" };
  }

  const latest = rounds.at(-1);
  if (latest?.turn?.pending === "stopped") return { label: "No reply", tone: "danger" };
  if (latest?.turn?.pending === "replying") return { label: "In conversation", tone: "ai" };

  const offer = latest ? roundOffer(latest) : null;
  if (offer?.coverage === "partial") return { label: "Partial offer", tone: "warning" };
  if (offer?.coverage === "full") return { label: "Offer received", tone: "muted" };
  if (supplier === BASELINE_SUPPLIER) return { label: "Baseline quote", tone: "muted" };
  return { label: workspace.negotiation ? "Waiting" : "Not contacted", tone: "muted" };
}

function isComparingOffers(workspace: Workspace) {
  const { negotiation, suppliers } = workspace;
  if (!negotiation) return false;
  if (negotiation.finishJustification !== null) return true;

  const { currentRound, maxRounds, turns } = negotiation;
  const everySupplierAnswered = suppliers.every(
    ({ supplier }) =>
      (currentRound === 1 && supplier === BASELINE_SUPPLIER) ||
      turns.some(
        (turn) => turn.supplier === supplier && turn.round === currentRound && turn.reply !== null,
      ),
  );
  return currentRound >= maxRounds && everySupplierAnswered;
}

export function workspaceStatus(workspace: Workspace): Chip & { isBusy: boolean } {
  const { negotiation } = workspace;
  if (!negotiation) return { label: "Not started", tone: "muted", isBusy: false };

  const { status, currentRound, maxRounds } = negotiation;
  switch (status) {
    case "ready":
      return { label: "Waiting to start", tone: "ai", isBusy: true };
    case "running":
      return {
        label: isComparingOffers(workspace)
          ? "Comparing final offers"
          : `Round ${currentRound} of up to ${maxRounds}`,
        tone: "ai",
        isBusy: true,
      };
    case "failed":
      return { label: `Stopped in round ${currentRound}`, tone: "danger", isBusy: false };
    case "completed":
      return negotiation.recommendation?.recommendedOfferId
        ? { label: `Completed in ${currentRound} rounds`, tone: "success", isBusy: false }
        : { label: "No eligible offer", tone: "warning", isBusy: false };
    default: {
      const _exhaustive: never = status;
      return _exhaustive;
    }
  }
}

export function negotiationActivity(workspace: Workspace) {
  const { negotiation } = workspace;
  if (!negotiation || !isInProgress(negotiation.status)) return null;
  if (negotiation.status === "ready") return "Waiting for the agents to start";

  const unanswered = negotiation.turns.find((turn) => turn.reply === null);
  if (unanswered) return `${supplierName(unanswered.supplier)} is replying`;
  if (isComparingOffers(workspace)) return "Brand agent is comparing the final offers";
  return "Brand agent is planning its next move";
}

export function negotiationPhases(workspace: Workspace): Phase[] {
  const { negotiation } = workspace;
  if (!negotiation) return [];

  const { status, currentRound, maxRounds } = negotiation;
  const isComparing = isComparingOffers(workspace);
  const inFocus: PhaseState = status === "failed" ? "stopped" : "active";

  function roundState(round: number): PhaseState {
    if (status === "completed") return round <= currentRound ? "done" : "skipped";
    if (round < currentRound) return "done";
    if (round > currentRound) return "todo";
    return isComparing ? "done" : inFocus;
  }

  function recommendationState(): PhaseState {
    if (status === "completed") return "done";
    return isComparing ? inFocus : "todo";
  }

  const rounds = Array.from({ length: maxRounds }, (_, index) => ({
    label: `Round ${index + 1}`,
    state: roundState(index + 1),
  }));
  return [...rounds, { label: "Recommendation", state: recommendationState() }];
}

export function recommendationView(workspace: Workspace): RecommendationView | null {
  const { negotiation, baseline } = workspace;
  if (negotiation?.status !== "completed" || !negotiation.recommendation) return null;

  const views = supplierViews(workspace);
  const { justification, mandatoryConstraints } = negotiation.recommendation;
  return {
    winner:
      views.flatMap(({ supplier, verdict }) =>
        verdict?.kind === "recommended" ? [{ supplier, offer: verdict.offer }] : [],
      )[0] ?? null,
    justification,
    stopReason:
      negotiation.finishJustification ??
      `Stopped after round ${negotiation.currentRound}, the last one allowed.`,
    constraints: describeConstraints({ constraints: mandatoryConstraints, baseline }),
    rejected: views.flatMap(({ supplier, verdict }) =>
      verdict?.kind === "rejected"
        ? [{ supplier, reasons: verdict.reasons, explanation: verdict.explanation }]
        : [],
    ),
  };
}

function describeConstraints({
  constraints,
  baseline,
}: {
  constraints: NonNullable<Negotiation["recommendation"]>["mandatoryConstraints"];
  baseline: Basket;
}) {
  const { maxLeadTimeDays, maxTotalPrice, maxUpfrontPaymentPercent, minQualityRating } =
    constraints;
  const described: string[] = [];
  if (maxLeadTimeDays) {
    described.push(quoted(`Lead time within ${maxLeadTimeDays.value} days`, maxLeadTimeDays));
  }
  if (maxTotalPrice) {
    const limit = formatMoney({ amount: maxTotalPrice.value, currency: baseline.currency });
    described.push(quoted(`Total up to ${limit}`, maxTotalPrice));
  }
  if (maxUpfrontPaymentPercent) {
    described.push(
      quoted(`Upfront payment up to ${maxUpfrontPaymentPercent.value}%`, maxUpfrontPaymentPercent),
    );
  }
  if (minQualityRating) {
    described.push(
      quoted(`Quality rating of at least ${minQualityRating.value}`, minQualityRating),
    );
  }
  return described;
}

function quoted(requirement: string, { source }: { source: string }) {
  return `${requirement}: “${source}”`;
}

export function failureView(workspace: Workspace) {
  const { negotiation } = workspace;
  if (negotiation?.status !== "failed") return null;

  const unanswered = negotiation.turns.find((turn) => turn.reply === null);
  const reason = FAILURE_REASONS[negotiation.failure ?? ""] ?? UNKNOWN_FAILURE;
  return {
    negotiationId: negotiation.id,
    title: `The negotiation stopped in round ${negotiation.currentRound}`,
    description: unanswered
      ? `${supplierName(unanswered.supplier)} did not reply. ${reason}`
      : reason,
  };
}
