import { storage } from "#imports";
import { domainOf } from "./routes";
import type { DomainSecret, SavedLogin } from "../types";

type SecretStore = Record<string, DomainSecret>;

// Saved logins live in chrome.storage.local, like the API key. They never reach the AI and are
// never written into a route: Waymark types the password itself during the run. See VISION.md §9.
export const secretsItem = storage.defineItem<SecretStore>("local:secrets", {
  fallback: {},
});

export async function getDomainSecret(domain: string): Promise<DomainSecret | null> {
  if (domain === "") {
    return null;
  }

  const store = await secretsItem.getValue();

  return store[domain] ?? null;
}

export async function getPasswordForUrl(url: string): Promise<string | null> {
  const secret = await getDomainSecret(domainOf(url));

  return secret?.password ?? null;
}

export async function saveDomainSecret(domain: string, secret: DomainSecret): Promise<void> {
  const store = await secretsItem.getValue();

  await secretsItem.setValue({ ...store, [domain]: secret });
}

export async function deleteDomainSecret(domain: string): Promise<void> {
  const store = await secretsItem.getValue();
  const { [domain]: _removed, ...rest } = store;

  await secretsItem.setValue(rest);
}

export async function listLogins(): Promise<SavedLogin[]> {
  const store = await secretsItem.getValue();

  return Object.entries(store)
    .map(([domain, secret]) => ({ domain, username: secret.username }))
    .sort((first, second) => first.domain.localeCompare(second.domain));
}
