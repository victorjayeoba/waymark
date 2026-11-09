import { afterEach, describe, expect, it, vi } from "vitest";
import { askedWaitMilliseconds, chatJson, retryWaitMilliseconds } from "../src/lib/ai/llm";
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
  vi.useRealTimers();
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

describe("waiting out rate limits", () => {
  const ok = () =>
    jsonResponse(200, {
      choices: [{ message: { content: '{"status":"done"}' } }],
      usage: { prompt_tokens: 900, completion_tokens: 40 },
    });
  const rateLimited = (headers: Record<string, string> = {}) =>
    new Response(JSON.stringify({ error: { message: "Rate limit reached." } }), {
      status: 429,
      headers: { "Content-Type": "application/json", ...headers },
    });

  it("waits as long as the provider asks, tells the side panel, then retries", async () => {
    vi.useFakeTimers();
    stubFetch(rateLimited({ "retry-after": "3" }), ok());

    const finished = vi.fn();
    const onWait = vi.fn(() => finished);
    const pending = chatJson(settings, messages, onWait);

    await vi.runAllTimersAsync();

    expect((await pending).ok).toBe(true);
    expect(onWait).toHaveBeenCalledWith(3000);
    expect(finished).toHaveBeenCalledTimes(1);
  });

  it("retries server errors too, and gives up after three retries", async () => {
    vi.useFakeTimers();

    const fetchMock = stubFetch(jsonResponse(503, {}), rateLimited(), rateLimited(), rateLimited());
    const pending = chatJson(settings, messages);

    await vi.runAllTimersAsync();

    expect(await pending).toMatchObject({
      ok: false,
      error: expect.stringContaining("Rate limited"),
    });
    expect(fetchMock).toHaveBeenCalledTimes(4);
  });

  it("reads how long to wait from the headers or from Groq's message", () => {
    const none = new Headers();

    expect(askedWaitMilliseconds(new Headers({ "retry-after": "2" }), "")).toBe(2000);
    expect(askedWaitMilliseconds(new Headers({ "retry-after-ms": "250" }), "")).toBe(250);
    expect(
      askedWaitMilliseconds(
        new Headers({ "retry-after": new Date(14_000).toUTCString() }),
        "",
        4000,
      ),
    ).toBe(10_000);
    expect(askedWaitMilliseconds(none, "Please try again in 2.346s. Need more tokens?")).toBe(2346);
    expect(askedWaitMilliseconds(none, "Please try again in 1m3.5s.")).toBe(63_500);
    expect(askedWaitMilliseconds(none, "Please try again in 450ms.")).toBe(450);
    expect(askedWaitMilliseconds(none, "Something else went wrong.")).toBeNull();
  });

  it("waits longer each time, never less than asked and never more than 30 seconds", () => {
    const full = () => 1;

    expect(retryWaitMilliseconds(null, 1, full)).toBe(2000);
    expect(retryWaitMilliseconds(null, 2, full)).toBe(4000);
    expect(retryWaitMilliseconds(null, 3, full)).toBe(8000);
    expect(retryWaitMilliseconds(null, 1, () => 0)).toBe(1000);
    expect(retryWaitMilliseconds(12_000, 1, full)).toBe(12_000);
    expect(retryWaitMilliseconds(90_000, 1, full)).toBe(30_000);
  });
});
