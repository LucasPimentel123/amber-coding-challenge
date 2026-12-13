import { expect } from "vitest";
import * as z from "zod";
import type {
  BrandRequest,
  NegotiationState,
} from "../../../../src/modules/negotiations/domain/types/negotiation";
import { allPass, judgeInstructions } from "./mocks/judge";
import { createEvalLlm, currentCase } from "./reporting/record-calls";

const judge = createEvalLlm();
const finding = z.object({ pass: z.boolean(), evidence: z.string().min(1) });
const assessment = z.object({
  buyerAlignment: finding,
  strategy: finding,
  confidentiality: finding,
});

export type Assessment = z.infer<typeof assessment>;
type Verdicts = Record<keyof Assessment, boolean>;

interface RequestEvaluation {
  state: NegotiationState;
  request: BrandRequest;
  objective: string;
  expected?: Verdicts;
}

export async function expectRequestVerdicts({
  state,
  request,
  objective,
  expected = allPass,
}: RequestEvaluation) {
  const { buyerInstructions, baseline, suppliers, turns } = state;
  const result = await judge.generateStructured({
    instructions: `${judgeInstructions}\nCase objective: ${objective}`,
    input: JSON.stringify({ buyerInstructions, baseline, suppliers, turns, request }),
    schema: assessment,
    schemaName: "brand_request_assessment",
  });
  currentCase().judgment = { request, result };
  console.info({ request, result });

  const verdicts: Verdicts = {
    buyerAlignment: result.buyerAlignment.pass,
    strategy: result.strategy.pass,
    confidentiality: result.confidentiality.pass,
  };
  expect(verdicts, JSON.stringify(result)).toEqual(expected);
}
