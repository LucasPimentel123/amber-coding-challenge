import type * as z from "zod";

export interface StructuredOutputRequest<T> {
  instructions: string;
  input: string;
  schema: z.ZodType<T>;
  schemaName: string;
}

export interface LlmService {
  generateStructured<T>(request: StructuredOutputRequest<T>): Promise<T>;
}
