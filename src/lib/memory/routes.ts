import type { Route, RunLog } from "../types";

const databaseName = "waymark";
const databaseVersion = 1;
const routeStore = "routes";
const runStore = "runs";
const staleAfterFailures = 2;

let database: Promise<IDBDatabase> | null = null;

export function domainOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
}

export async function getRoutes(domain: string): Promise<Route[]> {
  const db = await openDatabase();
  const routes = await requestResult<Route[]>(
    db.transaction(routeStore).objectStore(routeStore).index("domain").getAll(domain),
  );

  return routes.filter((route) => !route.stale);
}

export async function saveRoute(route: Route) {
  const db = await openDatabase();
  const transaction = db.transaction(routeStore, "readwrite");

  transaction.objectStore(routeStore).put(route);
  await transactionDone(transaction);
}

export async function recordRouteResult(id: string, succeeded: boolean) {
  const db = await openDatabase();
  const transaction = db.transaction(routeStore, "readwrite");
  const store = transaction.objectStore(routeStore);
  const route = await requestResult<Route | undefined>(store.get(id));

  if (route) {
    const failStreak = succeeded ? 0 : route.stats.failStreak + 1;

    store.put({
      ...route,
      stale: failStreak >= staleAfterFailures,
      stats: {
        runs: route.stats.runs + 1,
        successes: route.stats.successes + (succeeded ? 1 : 0),
        failStreak,
        lastSuccess: succeeded ? Date.now() : route.stats.lastSuccess,
      },
    });
  }

  await transactionDone(transaction);
}

export async function saveRun(log: RunLog) {
  const db = await openDatabase();
  const transaction = db.transaction(runStore, "readwrite");

  transaction.objectStore(runStore).put(log);
  await transactionDone(transaction);
}

function openDatabase(): Promise<IDBDatabase> {
  database ??= new Promise((resolve, reject) => {
    const request = indexedDB.open(databaseName, databaseVersion);

    request.onupgradeneeded = () => {
      const db = request.result;
      const routes = db.createObjectStore(routeStore, { keyPath: "id" });
      const runs = db.createObjectStore(runStore, { keyPath: "id" });

      routes.createIndex("domain", "domain");
      runs.createIndex("startedAt", "startedAt");
      runs.createIndex("domain", "domain");
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => {
      database = null;
      reject(request.error ?? new Error("Couldn't open the Waymark database."));
    };
  });

  return database;
}

function requestResult<T>(request: IDBRequest): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result as T);
    request.onerror = () => reject(request.error ?? new Error("Database request failed."));
  });
}

function transactionDone(transaction: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error ?? new Error("Database write failed."));
    transaction.onabort = () => reject(transaction.error ?? new Error("Database write aborted."));
  });
}
