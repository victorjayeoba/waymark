import { afterEach, describe, expect, it, vi } from "vitest";
import { chatJson } from "../src/lib/ai/llm";
import type { Settings } from "../src/lib/types";

const settings: Settings = {
  provider: "groq",
  baseUrl: "https://api.groq.com/openai/v1",
  apiKey: "test",
  model: "openai/gpt-oss-120b",
  visionModel: "",
};

const messages = [{ role: "user" as const, content: "plan" }];

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function stubFetch(...responses: Response[]) {
  const fetchMock = vi.fn(
    async (_url: string, _init?: RequestInit) => responses.shift() ?? jsonResponse(500, {}),
  );

  vi.stubGlobal("fetch", fetchMock);

  return fetchMock;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("chatJson", () => {
  it("returns the content and token usage of a normal reply", async () => {
    stubFetch(
      jsonResponse(200, {
        choices: [{ message: { content: '{"status":"done"}' } }],
        usage: { prompt_tokens: 900, completion_tokens: 40 },
      }),
    );

    expect(await chatJson(settings, messages)).toEqual({
      ok: true,
      data: { content: '{"status":"done"}', usage: { promptTokens: 900, completionTokens: 40 } },
    });
  });

  it("uses Groq's failed generation when its JSON check rejects the reply", async () => {
    stubFetch(
      jsonResponse(400, {
        error: {
          message: "Failed to validate JSON. Please adjust your prompt.",
          type: "invalid_request_error",
          code: "json_validate_failed",
          failed_generation: '{"status":"continue","actions":[{"do":"click","el":"4"}]}',
        },
      }),
    );

    const reply = await chatJson(settings, messages);

    expect(reply.ok && reply.data.content).toBe(
      '{"status":"continue","actions":[{"do":"click","el":"4"}]}',
    );
  });

  it("turns a rejected reply without a failed generation into an empty reply to retry", async () => {
    stubFetch(jsonResponse(400, { error: { code: "json_validate_failed", message: "x" } }));

    const reply = await chatJson(settings, messages);

    expect(reply.ok && reply.data.content).toBe("");
  });

  it("retries without JSON mode when the provider doesn't support it", async () => {
    const fetchMock = stubFetch(
      jsonResponse(400, { error: { message: "response_format json_object is not supported" } }),
      jsonResponse(200, { choices: [{ message: { content: '{"status":"done"}' } }] }),
    );

    const reply = await chatJson(settings, messages);
    const secondBody = JSON.parse(String(fetchMock.mock.calls[1]?.[1]?.body));

    expect(reply.ok).toBe(true);
    expect(secondBody.response_format).toBeUndefined();
  });

  it("reports a rejected key as a real error", async () => {
    stubFetch(jsonResponse(401, { error: { message: "Invalid API Key" } }));

    expect(await chatJson(settings, messages)).toEqual({
      ok: false,
      error: "The API key was rejected. Invalid API Key",
    });
  });
});
