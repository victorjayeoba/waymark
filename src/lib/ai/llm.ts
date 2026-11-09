import { z } from "zod";
import type { Result, Settings, Usage, WaitNotice } from "../types";

export type ConnectionCheck = {
  model: string;
  milliseconds: number;
};

export type ChatContentPart =
  { type: "text"; text: string } | { type: "image_url"; image_url: { url: string } };

export type ChatMessage = {
  role: "system" | "user" | "assistant";
  content: string | ChatContentPart[];
};

export type ChatReply = {
  content: string;
  usage: Usage;
};

type PostResult = { ok: true; response: Response } | { ok: false; error: string };

const testTimeoutMilliseconds = 20000;
const chatTimeoutMilliseconds = 90000;
const maxRetries = 3;
const baseRetryMilliseconds = 2000;
const maxRetryMilliseconds = 30000;

const tokenCount = z.number().catch(0);

const replySchema = z.object({
  choices: z.array(z.object({ message: z.object({ content: z.string() }) })).min(1),
  usage: z
    .object({ prompt_tokens: tokenCount, completion_tokens: tokenCount })
    .catch({ prompt_tokens: 0, completion_tokens: 0 }),
});

const providerErrorSchema = z.object({
  error: z.object({
    code: z.string().optional().catch(undefined),
    message: z.string().catch(""),
    failed_generation: z.string().optional().catch(undefined),
  }),
});

export async function testConnection(settings: Settings): Promise<Result<ConnectionCheck>> {
  const startedAt = Date.now();
  const posted = await postChat(
    settings,
    {
      model: settings.model,
      messages: [{ role: "user", content: "Reply with OK." }],
      max_tokens: 16,
    },
    testTimeoutMilliseconds,
  );

  if (!posted.ok) {
    return posted;
  }

  if (!posted.response.ok) {
    return { ok: false, error: await httpErrorMessage(posted.response) };
  }

  return {
    ok: true,
    data: { model: settings.model, milliseconds: Date.now() - startedAt },
  };
}

export async function chatJson(
  settings: Settings,
  messages: ChatMessage[],
  onWait?: WaitNotice,
): Promise<Result<ChatReply>> {
  const body = {
    model: settings.model,
    messages,
    temperature: 0,
    response_format: { type: "json_object" },
  };
  let posted = await postWithRetry(settings, body, onWait);

  if (posted.ok && posted.response.status === 400 && (await mentionsResponseFormat(posted))) {
    const { response_format: _unused, ...withoutFormat } = body;

    posted = await postWithRetry(settings, withoutFormat, onWait);
  }

  if (!posted.ok) {
    return posted;
  }

  if (posted.response.status === 400) {
    const rejected = await rejectedGeneration(posted.response);

    if (rejected !== null) {
      return {
        ok: true,
        data: { content: rejected, usage: { promptTokens: 0, completionTokens: 0 } },
      };
    }
  }

  if (!posted.response.ok) {
    return { ok: false, error: await httpErrorMessage(posted.response) };
  }

  return await readReply(posted.response);
}

export function askedWaitMilliseconds(
  headers: Headers,
  bodyText: string,
  now = Date.now(),
): number | null {
  const milliseconds = Number(headers.get("retry-after-ms"));

  if (headers.has("retry-after-ms") && Number.isFinite(milliseconds) && milliseconds >= 0) {
    return milliseconds;
  }

  const retryAfter = headers.get("retry-after");

  if (retryAfter) {
    const seconds = Number(retryAfter);
    const date = Date.parse(retryAfter);

    if (Number.isFinite(seconds)) {
      return seconds * 1000;
    }

    if (Number.isFinite(date)) {
      return Math.max(0, date - now);
    }
  }

  const asked = bodyText.match(/try again in (?:(\d+)m)?(\d+(?:\.\d+)?)(ms|s)\b/i);

  if (!asked) {
    return null;
  }

  const amount = Number(asked[2]);

  return (
    Number(asked[1] ?? 0) * 60000 + (asked[3]?.toLowerCase() === "ms" ? amount : amount * 1000)
  );
}

export function retryWaitMilliseconds(
  asked: number | null,
  attempt: number,
  random = Math.random,
): number {
  const growing = baseRetryMilliseconds * 2 ** (attempt - 1);
  const backoff = growing / 2 + random() * (growing / 2);

  return Math.round(Math.min(maxRetryMilliseconds, Math.max(asked ?? 0, backoff)));
}

async function rejectedGeneration(response: Response): Promise<string | null> {
  const error = await providerError(response);

  if (!error) {
    return null;
  }

  const invalidJson =
    error.code === "json_validate_failed" || /failed to validate json/i.test(error.message);

  return invalidJson ? (error.failed_generation ?? "") : null;
}

async function postWithRetry(
  settings: Settings,
  body: Record<string, unknown>,
  onWait: WaitNotice | undefined,
): Promise<PostResult> {
  let posted = await postChat(settings, body, chatTimeoutMilliseconds);

  for (let attempt = 1; attempt <= maxRetries; attempt += 1) {
    if (!posted.ok || !isRetryableStatus(posted.response.status)) {
      return posted;
    }

    const bodyText = await posted.response.clone().text();
    const wait = retryWaitMilliseconds(
      askedWaitMilliseconds(posted.response.headers, bodyText),
      attempt,
    );
    const finished = onWait?.(wait);

    await delay(wait);
    finished?.();
    posted = await postChat(settings, body, chatTimeoutMilliseconds);
  }

  return posted;
}

function isRetryableStatus(status: number): boolean {
  return status === 429 || status >= 500;
}

async function postChat(
  settings: Settings,
  body: Record<string, unknown>,
  timeoutMilliseconds: number,
): Promise<PostResult> {
  try {
    const response = await fetch(chatCompletionsUrl(settings.baseUrl), {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${settings.apiKey}`,
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMilliseconds),
    });

    return { ok: true, response };
  } catch (error) {
    return { ok: false, error: networkErrorMessage(error) };
  }
}

async function readReply(response: Response): Promise<Result<ChatReply>> {
  let body: unknown;

  try {
    body = await response.json();
  } catch {
    return { ok: false, error: "The provider sent a reply that isn't JSON." };
  }

  const reply = replySchema.safeParse(body);
  const content = reply.success ? reply.data.choices[0]?.message.content : undefined;

  if (!reply.success || content === undefined || content.trim() === "") {
    return { ok: false, error: "The AI sent an empty reply." };
  }

  const { usage } = reply.data;

  return {
    ok: true,
    data: {
      content,
      usage: { promptTokens: usage.prompt_tokens, completionTokens: usage.completion_tokens },
    },
  };
}

async function mentionsResponseFormat(posted: { response: Response }): Promise<boolean> {
  const text = await posted.response.clone().text();

  return /response_format|json_object|json mode/i.test(text);
}

function chatCompletionsUrl(baseUrl: string): string {
  return `${baseUrl.trim().replace(/\/+$/, "")}/chat/completions`;
}

function networkErrorMessage(error: unknown): string {
  if (error instanceof DOMException && error.name === "TimeoutError") {
    return "The provider took too long to answer.";
  }

  return "Couldn't reach the API base URL. Check the address and your connection.";
}

async function httpErrorMessage(response: Response): Promise<string> {
  const detail = await providerMessage(response);
  const reason = statusReason(response.status);

  return detail ? `${reason} ${detail}` : reason;
}

function statusReason(status: number): string {
  if (status === 401 || status === 403) {
    return "The API key was rejected.";
  }

  if (status === 404) {
    return "The model or API base URL wasn't found.";
  }

  if (status === 429) {
    return "Rate limited by the provider. Wait a moment and try again.";
  }

  return `The provider returned an error (${status}).`;
}

async function providerMessage(response: Response): Promise<string> {
  const error = await providerError(response);

  return error ? error.message.slice(0, 200) : "";
}

async function providerError(response: Response) {
  try {
    const parsed = providerErrorSchema.safeParse(await response.clone().json());

    return parsed.success ? parsed.data.error : null;
  } catch {
    return null;
  }
}

function delay(milliseconds: number): Promise<void> {
  return new Promise((done) => setTimeout(done, milliseconds));
}
