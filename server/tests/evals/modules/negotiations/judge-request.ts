import { expect } from "vitest";
import * as z from "zod";
import type {
  BrandRequest,
  NegotiationState,
} from "../../../../src/modules/negotiations/domain/types/negotiation";
import { createLlmService, LLM_PROVIDERS } from "../../../../src/shared/infrastructure/llm";
import { allPass, judgeInstructions } from "./mocks/judge";

const judge = createLlmService({ provider: LLM_PROVIDERS.openai });
const finding = z.object({ pass: z.boolean(), evidence: z.string().min(1) });
const assessment = z.object({
  buyerAlignment: finding,
  strategy: finding,
  confidentiality: finding,
});

type Verdicts = Record<keyof z.infer<typeof assessment>, boolean>;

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
  console.info({ request, result });

  const verdicts: Verdicts = {
    buyerAlignment: result.buyerAlignment.pass,
    strategy: result.strategy.pass,
    confidentiality: result.confidentiality.pass,
  };
  expect(verdicts, JSON.stringify(result)).toEqual(expected);
}
