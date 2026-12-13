import * as z from "zod";

export const purchaseOrderRequest = z.object({ id: z.uuid() });
export const executePurchaseOrderRequest = z.strictObject({});
