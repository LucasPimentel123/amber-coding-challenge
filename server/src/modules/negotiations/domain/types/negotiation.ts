export const NEGOTIATION_STATUSES = ["ready", "running", "completed", "failed"] as const;
export const MESSAGE_SENDERS = ["brand", "supplier"] as const;
export const DEFAULT_MAX_ROUNDS = 2;

export type NegotiationStatus = (typeof NEGOTIATION_STATUSES)[number];
export type MessageSender = (typeof MESSAGE_SENDERS)[number];
