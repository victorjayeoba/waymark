import { useEffect, useRef } from "react";
import type { Run } from "@/lib/types";
import { EmptyState, type EmptyStateProps } from "./EmptyState";
import { RunCard } from "./RunCard";

type MessageListProps = EmptyStateProps & {
  runs: Run[];
};

export function MessageList({ runs, ...starters }: MessageListProps) {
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
        <EmptyState {...starters} />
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
