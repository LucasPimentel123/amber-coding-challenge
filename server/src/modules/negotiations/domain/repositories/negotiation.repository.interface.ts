export interface StartNegotiation {
  brandId: string;
  scenarioId: string;
  buyerInstructions?: string;
}

export interface NegotiationRepository {
  start(input: StartNegotiation): Promise<{ id: string }>;
}
