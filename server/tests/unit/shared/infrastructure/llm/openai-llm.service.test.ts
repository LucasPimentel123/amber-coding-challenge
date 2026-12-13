import OpenAI from "openai";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as z from "zod";
import { LlmException, type LlmFailureReason } from "../../../../../src/shared/exceptions/llm.exception";
import OpenAiLlmService from "../../../../../src/shared/infrastructure/llm/openai-llm.service";

const supplierSchema = z.object({ supplier: z.string(), itemCount: z.number().int() });

const request = {
  instructions: "Extract the supplier.",
  input: "Factory Name: Prestige Manufacturing Co., Ltd. 3 items.",
  schema: supplierSchema,
  schemaName: "supplier",
};

type MessageContent = { type: "output_text"; text: string; annotations: [] } | { type: "refusal"; refusal: string };

function responsesApiBody({
  status = "completed",
  content,
  incompleteReason,
}: {
  status?: string;
  content: MessageContent[];
  incompleteReason?: string;
}) {
  return {
    id: "resp_1",
    object: "response",
    created_at: 0,
    model: "gpt-6.2-sol",
    status,
    incomplete_details: incompleteReason ? { reason: incompleteReason } : null,
    output: [{ type: "message", id: "msg_1", role: "assistant", status, content }],
    usage: { input_tokens: 12, output_tokens: 8, total_tokens: 20 },
  };
}

function outputText(text: string): MessageContent {
  return { type: "output_text", text, annotations: [] };
}

function serviceAnswering({ status, body }: { status: number; body: unknown }) {
  const sentBodies: unknown[] = [];
  const fetch = async (_url: string | URL | Request, init?: RequestInit) => {
    sentBodies.push(JSON.parse(String(init?.body)));
    return new Response(JSON.stringify(body), {
      status,
      headers: { "content-type": "application/json" },
    });
  };
  const client = new OpenAI({ apiKey: "sk-test", maxRetries: 0, fetch });
  const service = new OpenAiLlmService({ client, model: "gpt-6.2-sol", reasoningEffort: "low" });
  return { service, sentBodies };
}

async function failureReason(promise: Promise<unknown>): Promise<LlmFailureReason> {
  const error = await promise.then(
    () => {
      throw new Error("expected the call to fail");
    },
    (rejection: unknown) => rejection,
  );
  if (!(error instanceof LlmException)) throw error;
  return error.reason;
}

describe("OpenAiLlmService", () => {
  beforeEach(() => {
    vi.spyOn(console, "info").mockImplementation(() => {});
  });

  it("returns the parsed answer of a strict structured output request", async () => {
    const { service, sentBodies } = serviceAnswering({
      status: 200,
      body: responsesApiBody({
        content: [outputText(JSON.stringify({ supplier: "Prestige", itemCount: 3 }))],
      }),
    });

    expect(await service.generateStructured(request)).toEqual({ supplier: "Prestige", itemCount: 3 });
    expect(sentBodies).toEqual([
      expect.objectContaining({
        model: "gpt-6.2-sol",
        instructions: request.instructions,
        input: request.input,
        reasoning: { effort: "low" },
        store: false,
        text: { format: expect.objectContaining({ type: "json_schema", name: "supplier", strict: true }) },
      }),
    ]);
  });

  it("fails as incomplete when the answer was cut short", async () => {
    const { service } = serviceAnswering({
      status: 200,
      body: responsesApiBody({
        status: "incomplete",
        incompleteReason: "max_output_tokens",
        content: [outputText('{"supplier": "Pres')],
      }),
    });

    expect(await failureReason(service.generateStructured(request))).toBe("incomplete");
  });

  it("fails as refused when the model refuses", async () => {
    const { service } = serviceAnswering({
      status: 200,
      body: responsesApiBody({ content: [{ type: "refusal", refusal: "I can't help with that." }] }),
    });

    expect(await failureReason(service.generateStructured(request))).toBe("refused");
  });

  it("fails as invalid output when the answer breaks a rule the JSON schema can't express", async () => {
    const { service } = serviceAnswering({
      status: 200,
      body: responsesApiBody({
        content: [outputText(JSON.stringify({ supplier: "Prestige", itemCount: 2.5 }))],
      }),
    });

    expect(await failureReason(service.generateStructured(request))).toBe("invalid_output");
  });

  it("fails as unavailable when OpenAI rate limits the request", async () => {
    const { service } = serviceAnswering({
      status: 429,
      body: { error: { message: "Rate limit reached", type: "requests" } },
    });

    expect(await failureReason(service.generateStructured(request))).toBe("unavailable");
  });

  it("fails as not configured when the OpenAI account has no credits left", async () => {
    const { service } = serviceAnswering({
      status: 429,
      body: {
        error: {
          message: "You have no credits remaining.",
          type: "insufficient_quota",
          code: "credit_balance_exhausted",
        },
      },
    });

    expect(await failureReason(service.generateStructured(request))).toBe("not_configured");
  });

  it("fails as not configured when OpenAI rejects the API key", async () => {
    const { service } = serviceAnswering({
      status: 401,
      body: { error: { message: "Incorrect API key provided", type: "invalid_request_error" } },
    });

    expect(await failureReason(service.generateStructured(request))).toBe("not_configured");
  });
});

describe("OpenAI tool calls", () => {
  const request = {
    instructions: "Choose one contact",
    context: "Only supplier 3 remains",
    user: "Speed matters",
    tools: [{
      name: "contact",
      description: "Request a quote",
      parameters: z.object({ supplierId: z.literal(3) }),
    }],
    history: [{ name: "contact", id: "prev", arguments: { supplierId: 2 }, result: "35 days" }],
  };
  const call = {
    type: "function_call", call_id: "next", id: "fc_test", name: "contact",
    arguments: '{"supplierId":3}', status: "completed",
  };
  function withCalls(output: unknown[]) {
    return serviceAnswering({ status: 200, body: { ...responsesApiBody({ content: [] }), output } });
  }

  it("requires one action and preserves user, context, previous action and result", async () => {
    const { service, sentBodies } = withCalls([call]);
    expect(await service.generateToolCall(request)).toEqual({
      name: "contact", arguments: { supplierId: 3 },
    });
    expect(sentBodies[0]).toMatchObject({
      instructions: request.instructions,
      store: false, tool_choice: "required", parallel_tool_calls: false,
      tools: [{ type: "function", name: "contact", strict: true }],
      input: [
        { role: "developer", content: request.context }, { role: "user", content: request.user },
        { type: "function_call", call_id: "prev", arguments: '{"supplierId":2}' },
        { type: "function_call_output", call_id: "prev", output: "35 days" },
      ],
    });
  });

  it("rejects missing, parallel, unknown and out-of-schema tool calls", async () => {
    for (const output of [[], [call, call], [{ ...call, name: "unknown" }], [{ ...call, arguments: '{"supplierId":2}' }]]) {
      const { service } = withCalls(output);
      expect(await failureReason(service.generateToolCall(request))).toBe("invalid_output");
    }
  });
});
