import { type FormEvent, type ReactNode, useState } from "react";
import { Play } from "lucide-react";
import type { Route } from "@/lib/types";

type RouteCardProps = {
  route: Route;
  canRun: boolean;
  onRun: (route: Route, values: Record<string, string>) => void;
};

export function RouteCard({ route, canRun, onRun }: RouteCardProps) {
  const [values, setValues] = useState<Record<string, string>>({});

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    onRun(route, givenValues(values));
  }

  return (
    <form className="route-card" onSubmit={handleSubmit}>
      <p className="route-description">{withBlanks(route.description)}</p>
      <p className="route-meta">{routeMeta(route)}</p>
      {route.blanks.map((blank) => (
        <label key={blank} className="field">
          <span className="field-label">{blank}</span>
          <input
            className="field-input"
            value={values[blank] ?? ""}
            placeholder="Empty: ask me"
            onChange={(event) => setValues({ ...values, [blank]: event.target.value })}
            spellCheck={false}
            autoComplete="off"
          />
        </label>
      ))}
      <div className="route-actions">
        <button className="primary-button" type="submit" disabled={!canRun}>
          <Play size={14} strokeWidth={1.5} />
          Run
        </button>
      </div>
    </form>
  );
}

function withBlanks(description: string): ReactNode[] {
  return description.split(/(\{[a-z][\w-]*\})/i).map((part, position) =>
    position % 2 === 1 ? (
      <span key={position} className="route-blank">
        {part.slice(1, -1)}
      </span>
    ) : (
      part
    ),
  );
}

function routeMeta(route: Route): string {
  const steps = route.steps.length === 1 ? "1 step" : `${route.steps.length} steps`;
  const { runs, successes } = route.stats;

  return `${steps} · worked ${successes} of ${runs} ${runs === 1 ? "run" : "runs"}`;
}

function givenValues(values: Record<string, string>): Record<string, string> {
  return Object.fromEntries(
    Object.entries(values)
      .map(([blank, value]) => [blank, value.trim()])
      .filter(([, value]) => value !== ""),
  );
}
