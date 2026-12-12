import type * as z from "zod";

export interface StructuredOutputRequest<T> {
  instructions: string;
  input: string;
  // Strict structured outputs require every field: a missing value is `.nullable()`, never
  // `.optional()`, and transforms and `z.record` can't be expressed. FakeLlmService enforces this.
  schema: z.ZodType<T>;
  schemaName: string;
}

export interface LlmService {
  generateStructured<T>(request: StructuredOutputRequest<T>): Promise<T>;
}
