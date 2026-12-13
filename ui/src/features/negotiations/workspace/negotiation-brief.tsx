import {
  Circle,
  CircleAlert,
  CircleCheck,
  LoaderCircle,
  CircleMinus,
  Sparkles,
} from "lucide-react";
import { useId, useState } from "react";

import { Button } from "@/components/ui/button";
import type { Workspace } from "@/features/negotiations/negotiations.queries";
import { useStartNegotiation } from "@/features/negotiations/negotiations.queries";
import {
  negotiationActivity,
  negotiationPhases,
  type Phase,
} from "@/features/negotiations/workspace/negotiation-view";
import { TypingDots } from "@/features/negotiations/workspace/supplier-column";
import { describeError } from "@/lib/api/client";
import { cn } from "@/lib/utils";

const MAX_INSTRUCTIONS_LENGTH = 2_000;
const NO_INSTRUCTIONS =
  "No instructions. The agent balances cost, quality, lead time and payment terms.";

interface NegotiationBriefProps {
  brandSlug: string;
  workspace: Workspace;
}

export function NegotiationBrief({ brandSlug, workspace }: NegotiationBriefProps) {
  return (
    <section aria-label="Brief" className="flex shrink-0 flex-col gap-2.5 border-b px-6 py-4">
      {workspace.negotiation ? (
        <Progress workspace={workspace} instructions={workspace.negotiation.buyerInstructions} />
      ) : (
        <StartForm brandSlug={brandSlug} scenarioId={workspace.scenarioId} />
      )}
    </section>
  );
}

function StartForm({ brandSlug, scenarioId }: { brandSlug: string; scenarioId: string }) {
  const instructionsId = useId();
  const [instructions, setInstructions] = useState("");
  const start = useStartNegotiation(brandSlug);

  return (
    <form
      className="flex flex-col gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        start.mutate({ scenarioId, buyerInstructions: instructions });
      }}
    >
      <div className="flex flex-wrap items-end gap-3">
        <div className="flex flex-[1_1_420px] flex-col gap-1.5">
          <label htmlFor={instructionsId} className="text-[13px] font-medium">
            Instructions for the brand agent{" "}
            <span className="font-normal text-muted-foreground">(optional)</span>
          </label>
          <textarea
            id={instructionsId}
            rows={2}
            maxLength={MAX_INSTRUCTIONS_LENGTH}
            value={instructions}
            disabled={start.isPending}
            onChange={(event) => setInstructions(event.target.value)}
            placeholder="For example: delivery within 30 days is a must. Prefer the lowest upfront payment."
            className="min-h-16 w-full resize-y rounded-md border border-input bg-background px-3 py-2.5 leading-normal outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:opacity-50"
          />
        </div>
        <Button type="submit" variant="ai" size="lg" className="h-11" disabled={start.isPending}>
          {start.isPending ? <LoaderCircle className="animate-spin" /> : <Sparkles />}
          Start negotiation
        </Button>
      </div>
      {start.isError ? (
        <p role="alert" className="text-[13px] text-destructive">
          Couldn’t start the negotiation. {describeError(start.error)}
        </p>
      ) : (
        <p className="text-xs text-muted-foreground">
          The brand agent negotiates the whole order with three suppliers, in English, for at least
          two rounds, then recommends one offer.
        </p>
      )}
    </form>
  );
}

function Progress({
  workspace,
  instructions,
}: {
  workspace: Workspace;
  instructions: string | null;
}) {
  const activity = negotiationActivity(workspace);

  return (
    <>
      <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
        <div className="flex min-w-0 flex-[1_1_420px] flex-col gap-0.5">
          <span className="text-xs font-medium text-muted-foreground">Your instructions</span>
          <p className="leading-normal whitespace-pre-line">{instructions ?? NO_INSTRUCTIONS}</p>
        </div>
        <ol
          aria-label="Progress"
          className="flex flex-wrap items-center gap-x-3.5 gap-y-1.5 text-xs"
        >
          {negotiationPhases(workspace).map((phase) => (
            <PhaseStep key={phase.label} phase={phase} />
          ))}
        </ol>
      </div>
      {activity ? (
        <p role="status" className="flex items-center gap-2 text-[13px] text-ai">
          <TypingDots />
          {activity}
        </p>
      ) : null}
    </>
  );
}

const PHASE_STYLES = {
  done: {
    icon: CircleCheck,
    iconClassName: "text-success",
    className: "font-medium",
    hint: "done",
  },
  active: {
    icon: LoaderCircle,
    iconClassName: "animate-spin",
    className: "font-semibold text-ai",
    hint: "in progress",
  },
  stopped: {
    icon: CircleAlert,
    iconClassName: "",
    className: "font-semibold text-destructive",
    hint: "stopped",
  },
  todo: {
    icon: Circle,
    iconClassName: "text-zinc-400",
    className: "font-medium text-muted-foreground",
    hint: "not started",
  },
  skipped: {
    icon: CircleMinus,
    iconClassName: "text-zinc-400",
    className: "font-medium text-muted-foreground line-through",
    hint: "skipped",
  },
} as const;

function PhaseStep({ phase }: { phase: Phase }) {
  const { icon: Icon, iconClassName, className, hint } = PHASE_STYLES[phase.state];
  return (
    <li className={cn("flex items-center gap-1.5", className)}>
      <Icon aria-hidden className={cn("size-3.5", iconClassName)} />
      {phase.label}
      <span className="sr-only">({hint})</span>
    </li>
  );
}
