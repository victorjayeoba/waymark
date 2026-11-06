import { useEffect, useRef } from "react";
import type { Run } from "@/lib/types";
import { EmptyState } from "./EmptyState";
import { RunCard } from "./RunCard";

type MessageListProps = {
  runs: Run[];
  onPickSuggestion: (text: string) => void;
};

export function MessageList({ runs, onPickSuggestion }: MessageListProps) {
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const list = listRef.current;

    if (list) {
      list.scrollTop = list.scrollHeight;
    }
  }, [runs]);

  if (runs.length === 0) {
    return (
      <div className="messages">
        <EmptyState onPick={onPickSuggestion} />
      </div>
    );
  }

  return (
    <div className="messages" ref={listRef}>
      {runs.map((run) => (
        <section key={run.id} className="exchange">
          <div className="bubble">{run.request}</div>
          <RunCard run={run} />
        </section>
      ))}
    </div>
  );
}
