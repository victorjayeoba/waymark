import { useEffect, useState } from "react";
import { claudeLinkItem } from "@/lib/ai/settings";
import type { ClaudeLinkStatus } from "@/lib/types";

export function useClaudeLink(): ClaudeLinkStatus {
  const [status, setStatus] = useState<ClaudeLinkStatus>("off");

  useEffect(() => {
    void claudeLinkItem.getValue().then(setStatus);

    return claudeLinkItem.watch(setStatus);
  }, []);

  return status;
}
