import * as z from "zod";

export const startNegotiationRequest = z.strictObject({
  scenarioId: z.uuid(),
  buyerInstructions: z.string().optional(),
});

export const negotiationRequest = z.object({ negotiationId: z.uuid() });
