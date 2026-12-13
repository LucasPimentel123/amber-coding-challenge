import * as z from "zod";

export const issuePurchaseOrderRequest = z.strictObject({
  negotiationId: z.uuid(),
  offerId: z.uuid(),
});
