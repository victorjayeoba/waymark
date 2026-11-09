import { useEffect, useState } from "react";
import { useActiveTab } from "@/hooks/useActiveTab";
import { domainOf, getRoutes } from "@/lib/memory/routes";
import type { Route } from "@/lib/types";
import { RouteCard } from "./RouteCard";

type SavedRoutesProps = {
  canRun: boolean;
  onRun: (route: Route, values: Record<string, string>) => void;
};

export function SavedRoutes({ canRun, onRun }: SavedRoutesProps) {
  const tab = useActiveTab();
  const [routes, setRoutes] = useState<Route[] | null>(null);
  const tabKnown = tab !== null;
  const domain = domainOf(tab?.url ?? "");

  useEffect(() => {
    if (!tabKnown) {
      return;
    }

    let current = true;
    const found = domain === "" ? Promise.resolve([]) : getRoutes(domain);

    void found
      .catch(() => [])
      .then((list) => {
        if (current) {
          setRoutes(newestFirst(list));
        }
      });

    return () => {
      current = false;
    };
  }, [tabKnown, domain]);

  return (
    <main className="routes">
      <p className="routes-intro">
        <strong>{domain || "This page"}</strong> · runs with no AI
      </p>
      {routes?.length === 0 ? (
        <p className="routes-empty">Nothing saved yet. Do a task here once.</p>
      ) : null}
      {routes?.map((route) => (
        <RouteCard key={route.id} route={route} canRun={canRun} onRun={onRun} />
      ))}
    </main>
  );
}

function newestFirst(routes: Route[]): Route[] {
  return [...routes].sort(
    (first, second) =>
      (second.stats.lastSuccess ?? second.createdAt) - (first.stats.lastSuccess ?? first.createdAt),
  );
}
