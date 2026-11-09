import { useEffect, useRef, useState } from "react";
import { claudeAccessItem } from "@/lib/ai/settings";
import { parseClaudeCall, parseClaudeCancel } from "@/lib/messages";
import { useStoredFlag } from "./useStoredFlag";
import type { ClaudeCall, ClaudeLinkStatus, ClaudeReply } from "@/lib/types";

type ClaudeHandlers = {
  call: (call: ClaudeCall) => Promise<ClaudeReply>;
  cancel: (id: string) => void;
  disconnect: () => void;
};

// The waymark-mcp helper listens here; keep it in step with the port in mcp/server.js.
const helperUrl = "ws://127.0.0.1:47621";
const retryMilliseconds = 3000;

export function useClaudeLink(handlers: ClaudeHandlers): ClaudeLinkStatus {
  const enabled = useStoredFlag(claudeAccessItem);
  const [status, setStatus] = useState<ClaudeLinkStatus>("off");
  const latest = useRef(handlers);

  latest.current = handlers;

  useEffect(() => {
    if (!enabled) {
      setStatus("off");
      return;
    }

    let socket: WebSocket | undefined;
    let retry: number | undefined;
    let closed = false;

    const connect = () => {
      const current = new WebSocket(helperUrl);

      socket = current;
      current.onopen = () => setStatus("connected");
      current.onmessage = (event) => {
        const call = parseClaudeCall(event.data);

        if (call) {
          void answer(current, call, latest.current.call);
          return;
        }

        const cancelledId = parseClaudeCancel(event.data);

        if (cancelledId) {
          latest.current.cancel(cancelledId);
        }
      };
      current.onclose = () => {
        latest.current.disconnect();

        if (!closed) {
          setStatus("waiting");
          retry = window.setTimeout(connect, retryMilliseconds);
        }
      };
    };

    setStatus("waiting");
    connect();

    return () => {
      closed = true;
      window.clearTimeout(retry);
      socket?.close();
    };
  }, [enabled]);

  return status;
}

async function answer(
  socket: WebSocket,
  call: ClaudeCall,
  handle: (call: ClaudeCall) => Promise<ClaudeReply>,
) {
  const reply = await handle(call).catch((error: unknown): ClaudeReply => ({
    text: `Waymark hit an error: ${error instanceof Error ? error.message : "unknown error"}`,
    isError: true,
  }));

  if (socket.readyState === WebSocket.OPEN) {
    socket.send(JSON.stringify({ type: "reply", id: call.id, ...reply }));
  }
}
