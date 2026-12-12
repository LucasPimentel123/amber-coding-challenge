import { zodTextFormat } from "openai/helpers/zod";
import type * as z from "zod";

export function toOpenAiTextFormat<T>({
  schema,
  schemaName,
}: {
  schema: z.ZodType<T>;
  schemaName: string;
}) {
  return zodTextFormat(schema, schemaName);
}
