import { type FormEvent, useEffect, useState } from "react";
import { Trash2 } from "lucide-react";
import { useActiveTab } from "@/hooks/useActiveTab";
import { deleteDomainSecret, listLogins, saveDomainSecret } from "@/lib/memory/secrets";
import { domainOf } from "@/lib/memory/routes";
import type { SavedLogin } from "@/lib/types";

export function Logins() {
  const tab = useActiveTab();
  const [logins, setLogins] = useState<SavedLogin[]>([]);
  const [domain, setDomain] = useState("");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const activeDomain = tab?.url?.startsWith("http") ? domainOf(tab.url) : "";
  const canSave = domain.trim() !== "" && password !== "";

  useEffect(() => {
    void listLogins().then(setLogins);
  }, []);

  useEffect(() => {
    setDomain((current) => (current === "" ? activeDomain : current));
  }, [activeDomain]);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();

    if (!canSave) {
      return;
    }

    const trimmed = username.trim();

    await saveDomainSecret(domain.trim(), {
      password,
      ...(trimmed === "" ? {} : { username: trimmed }),
    });
    setPassword("");
    setUsername("");
    setLogins(await listLogins());
  }

  async function remove(target: string) {
    await deleteDomainSecret(target);
    setLogins(await listLogins());
  }

  return (
    <section className="settings-card">
      <div className="settings-intro">
        <h2 className="settings-heading">Saved logins</h2>
        <p className="settings-text">
          Waymark types these passwords for you during a run. They stay in this browser and are
          never sent to the AI or stored in a route.
        </p>
      </div>
      <form className="field-group" onSubmit={handleSubmit}>
        <label className="field">
          <span className="field-label">Site</span>
          <input
            className="field-input"
            value={domain}
            placeholder="github.com"
            onChange={(event) => setDomain(event.target.value)}
            spellCheck={false}
            autoComplete="off"
          />
        </label>
        <label className="field">
          <span className="field-label">Username or email (optional)</span>
          <input
            className="field-input"
            value={username}
            onChange={(event) => setUsername(event.target.value)}
            spellCheck={false}
            autoComplete="off"
          />
        </label>
        <label className="field">
          <span className="field-label">Password</span>
          <input
            className="field-input"
            type="password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            autoComplete="off"
          />
        </label>
        <div className="settings-actions">
          <button className="primary-button" type="submit" disabled={!canSave}>
            Save login
          </button>
        </div>
      </form>
      {logins.length > 0 ? (
        <ul className="logins-list">
          {logins.map((login) => (
            <li key={login.domain} className="login-row">
              <span className="login-domain">{login.domain}</span>
              {login.username ? <span className="login-user">{login.username}</span> : null}
              <button
                type="button"
                className="icon-button"
                aria-label={`Delete login for ${login.domain}`}
                title="Delete"
                onClick={() => void remove(login.domain)}
              >
                <Trash2 size={16} strokeWidth={1.5} />
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}
