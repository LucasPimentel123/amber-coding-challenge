import * as z from "zod";

const MAX_BUYER_INSTRUCTIONS_LENGTH = 2_000;

export const startNegotiationRequest = z.strictObject({
  scenarioId: z.uuid(),
  buyerInstructions: z
    .string()
    .trim()
    .max(MAX_BUYER_INSTRUCTIONS_LENGTH)
    .transform((note) => note || undefined)
    .optional(),
});

export const negotiationRequest = z.object({ negotiationId: z.uuid() });
