import assert from "node:assert/strict";
import { createServer } from "node:net";
import { afterEach, beforeEach, test } from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { WebSocket, WebSocketServer } from "ws";

const idleMilliseconds = 1500;
let port;
let cleanups;

beforeEach(async () => {
  port = await freePort();
  cleanups = [];
});

afterEach(async () => {
  await Promise.all(cleanups.map((cleanup) => cleanup()));
});

test("windows share one connection instead of closing each other", async () => {
  const first = await openWindow();
  const second = await openWindow();
  const third = await openWindow();

  await connectExtension();

  for (const window of [first, second, third]) {
    assert.match((await window.call("start_task", { task: "a" })).text, /^started/);
    assert.match((await window.call("finish_task", { summary: "x" })).text, /^Ended the task/);
  }
});

test("a second window is told Waymark is busy and can't touch the running task", async () => {
  const first = await openWindow();
  const second = await openWindow();
  const extension = await connectExtension();

  await first.call("start_task", { task: "a" });

  const start = await second.call("start_task", { task: "b" });
  const act = await second.call("act", { actions: [] });

  assert.equal(start.isError, true);
  assert.match(start.text, /busy/);
  assert.equal(act.isError, true);
  assert.deepEqual(extension.tools(), ["start_task"]);
  assert.match((await first.call("read_page")).text, /^did read_page/);
});

test("a failed check keeps the task with its window", async () => {
  const first = await openWindow();
  const second = await openWindow();

  await connectExtension({ finish_task: "The check failed (no text), so the task isn't done." });
  await first.call("start_task", { task: "a" });
  await first.call("finish_task", { summary: "x", check: { kind: "text_present", text: "y" } });

  assert.match((await second.call("start_task", { task: "b" })).text, /busy/);
});

test("an abandoned task frees up, and a closed window's task is ended", async () => {
  const first = await openWindow();
  const second = await openWindow();
  const extension = await connectExtension();

  await first.call("start_task", { task: "a" });
  await delay(idleMilliseconds + 200);
  assert.match((await second.call("start_task", { task: "b" })).text, /^started/);

  await second.close();
  await until(() => extension.tools().at(-1) === "finish_task");
  assert.match((await first.call("start_task", { task: "c" })).text, /^started/);
});

test("another window takes over when the one holding the connection closes", async () => {
  const first = await openWindow();
  const second = await openWindow();
  const third = await openWindow();
  const extension = await connectExtension();

  await first.close();
  await until(() => extension.socket.readyState === WebSocket.CLOSED);

  const waiting = second.call("start_task", { task: "a" });

  await connectExtension();
  assert.match((await waiting).text, /^started/);
  assert.match((await third.call("start_task", { task: "b" })).text, /busy/);
});

test("a running task carries on when the window holding the connection closes", async () => {
  const first = await openWindow();
  const second = await openWindow();
  const third = await openWindow();
  const extension = await connectExtension({ act: null });

  await third.call("start_task", { task: "a" });

  const cutOff = third.call("act", { actions: [] });

  await until(() => extension.tools().includes("act"));
  await first.close();
  assert.match((await cutOff).text, /task is still open/);

  const next = await connectExtension();

  await delay(idleMilliseconds - 300);
  assert.match((await third.call("read_page")).text, /^did read_page/);
  assert.match((await second.call("start_task", { task: "b" })).text, /busy/);
  assert.deepEqual(next.tools(), ["read_page"]);
});

test("a task left by the window that closed is ended", async () => {
  const first = await openWindow();

  await openWindow();

  const extension = await connectExtension();

  await first.call("start_task", { task: "a" });
  await first.close();
  await until(() => extension.socket.readyState === WebSocket.CLOSED);

  const next = await connectExtension();

  await until(() => next.tools().includes("finish_task"));
});

test("the first Chrome copy stays connected and a second one is refused", async () => {
  const window = await openWindow();
  const extension = await connectExtension();

  await assert.rejects(openSocket({ origin: "chrome-extension://other" }), /409/);
  await assert.rejects(openSocket({ origin: "https://evil.example" }), /401/);
  assert.equal(extension.socket.readyState, WebSocket.OPEN);
  assert.match((await window.call("start_task", { task: "a" })).text, /^started/);
});

test("a helper from 0.1.0 gives up the port to a new one, never the other way round", async () => {
  const old = new WebSocketServer({
    host: "127.0.0.1",
    port,
    verifyClient: ({ req }) => req.headers["x-waymark-takeover"] === "1",
  });
  old.on("connection", (socket) => {
    socket.close();
    old.close();
  });

  const window = await openWindow();

  await connectExtension();
  await assert.rejects(openSocket({ headers: { "x-waymark-takeover": "1" } }), /401/);
  assert.match((await window.call("start_task", { task: "a" })).text, /^started/);
});

async function openWindow() {
  const client = new Client({ name: "test", version: "1" });

  await client.connect(
    new StdioClientTransport({
      command: process.execPath,
      args: [fileURLToPath(new URL("server.js", import.meta.url))],
      env: {
        ...process.env,
        WAYMARK_MCP_PORT: String(port),
        WAYMARK_MCP_IDLE: String(idleMilliseconds),
      },
    }),
  );
  cleanups.push(() => client.close());
  // The first window must own the port before the next one opens.
  await until(() => canConnect());

  return {
    close: () => client.close(),
    call: async (name, args = {}) => {
      const { content, isError } = await client.callTool({ name, arguments: args });

      return { text: content[0].text, isError };
    },
  };
}

async function connectExtension(replies = {}) {
  const calls = [];
  const socket = await until(() =>
    openSocket({ origin: "chrome-extension://waymark" }).catch(() => null),
  );
  const defaults = { start_task: "started", finish_task: "Ended the task. No route was saved." };

  socket.on("message", (data) => {
    const call = JSON.parse(data.toString());

    if (call.type !== "call") {
      return;
    }

    calls.push(call.tool);

    // null leaves the call unanswered, like a step cut off midway.
    if (replies[call.tool] === null) {
      return;
    }

    const text = replies[call.tool] ?? defaults[call.tool] ?? `did ${call.tool}`;

    socket.send(JSON.stringify({ type: "reply", id: call.id, text }));
  });
  cleanups.push(() => socket.close());

  return { socket, tools: () => calls };
}

function openSocket(options) {
  return new Promise((resolve, reject) => {
    const socket = new WebSocket(`ws://127.0.0.1:${port}`, options);

    socket.on("open", () => resolve(socket));
    socket.on("error", reject);
  });
}

function canConnect() {
  return openSocket({ headers: { "x-waymark-peer": "1" } }).then(
    (socket) => {
      socket.close();
      return true;
    },
    () => false,
  );
}

async function until(check) {
  for (let attempt = 0; attempt < 100; attempt += 1) {
    const value = await check();

    if (value) {
      return value;
    }

    await delay(50);
  }

  throw new Error("Timed out waiting");
}

function freePort() {
  return new Promise((resolve) => {
    const server = createServer().listen(0, "127.0.0.1", () => {
      const { port: free } = server.address();

      server.close(() => resolve(free));
    });
  });
}
