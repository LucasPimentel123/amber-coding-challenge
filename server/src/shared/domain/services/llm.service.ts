import type * as z from "zod";

export interface StructuredOutputRequest<T> {
  instructions: string;
  input: string;
  user?: string | null;
  // Strict structured outputs require every field: a missing value is `.nullable()`, never
  // `.optional()`, and transforms and `z.record` can't be expressed. FakeLlmService enforces this.
  schema: z.ZodType<T>;
  schemaName: string;
}

export interface ToolDefinition {
  name: string;
  description: string;
  parameters: z.ZodType;
}

export interface ToolCall {
  name: string;
  arguments: unknown;
}

export interface ToolCallRequest {
  instructions: string;
  context: string;
  user: string | null;
  history: (ToolCall & { id: string; result: string })[];
  tools: ToolDefinition[];
}

export interface LlmService {
  generateToolCall(request: ToolCallRequest): Promise<ToolCall>;
  generateStructured<T>(request: StructuredOutputRequest<T>): Promise<T>;
}
