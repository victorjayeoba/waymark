import { type FormEvent, useEffect, useState } from "react";
import { Check, ChevronDown, LoaderCircle, TriangleAlert, X } from "lucide-react";
import { type ConnectionCheck, testConnection } from "@/lib/ai/llm";
import { type Provider, providerById, providerForKey, providers } from "@/lib/ai/providers";
import { defaultSettings, loadSettings, settingsItem } from "@/lib/ai/settings";
import type { ClaudeLinkStatus, ProviderId, Settings as SettingsValues } from "@/lib/types";
import { ClaudeAccess } from "./ClaudeAccess";
import { Logins } from "./Logins";
import { Permissions } from "./Permissions";
import { Sound } from "./Sound";

type TestState =
  | { kind: "idle" }
  | { kind: "testing" }
  | { kind: "connected"; check: ConnectionCheck }
  | { kind: "failed"; message: string };

type TextField = "baseUrl" | "apiKey" | "model" | "visionModel";

type SettingsProps = {
  claudeStatus: ClaudeLinkStatus;
};

export function Settings({ claudeStatus }: SettingsProps) {
  const [values, setValues] = useState<SettingsValues>(defaultSettings);
  const [saved, setSaved] = useState(false);
  const [test, setTest] = useState<TestState>({ kind: "idle" });
  const provider = providerById(values.provider);
  const isCustom = values.provider === "custom";
  const keyMismatch = mismatchedKeyProvider(values);
  const canTest =
    values.baseUrl.trim() !== "" &&
    values.apiKey.trim() !== "" &&
    values.model.trim() !== "" &&
    test.kind !== "testing";

  useEffect(() => {
    void loadSettings().then(setValues);
  }, []);

  function markChanged() {
    setSaved(false);
    setTest({ kind: "idle" });
  }

  function update(field: TextField, value: string) {
    setValues((current) => ({ ...current, [field]: value }));
    markChanged();
  }

  function selectProvider(id: ProviderId) {
    const next = providerById(id);

    setValues((current) => ({
      ...current,
      provider: id,
      baseUrl: id === "custom" ? current.baseUrl : next.baseUrl,
    }));
    markChanged();
  }

  async function handleTest() {
    setTest({ kind: "testing" });

    const result = await testConnection(values);

    if (result.ok) {
      setTest({ kind: "connected", check: result.data });
    } else {
      setTest({ kind: "failed", message: result.error });
    }
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    await settingsItem.setValue(values);
    setSaved(true);
  }

  return (
    <main className="settings">
      <form className="settings-card" onSubmit={handleSubmit}>
        <div className="settings-intro">
          <h2 className="settings-heading">AI provider</h2>
          <p className="settings-text">Your own key. It stays in this browser.</p>
        </div>
        <label className="field">
          <span className="field-label">Provider</span>
          <div className="select-wrap">
            <select
              className="field-input select"
              value={values.provider}
              onChange={(event) => selectProvider(event.target.value as ProviderId)}
            >
              {providers.map((option) => (
                <option key={option.id} value={option.id}>
                  {option.label}
                </option>
              ))}
            </select>
            <ChevronDown className="select-icon" size={16} strokeWidth={1.5} />
          </div>
        </label>
        {isCustom ? (
          <Field
            label="API base URL"
            hint="Any OpenAI-compatible endpoint."
            value={values.baseUrl}
            onChange={(value) => update("baseUrl", value)}
          />
        ) : null}
        <div className="field-group">
          <Field
            label="API key"
            hint={isCustom ? "Only sent to your endpoint." : `Only sent to ${provider.label}.`}
            type="password"
            value={values.apiKey}
            onChange={(value) => update("apiKey", value)}
          />
          {keyMismatch ? (
            <KeyMismatch
              keyProvider={keyMismatch}
              onSwitch={() => selectProvider(keyMismatch.id)}
            />
          ) : null}
        </div>
        <Field
          label="Model"
          hint={provider.modelHint}
          value={values.model}
          onChange={(value) => update("model", value)}
        />
        <Field
          label="Vision model (optional)"
          hint={`${provider.visionHint} Last resort: gets a screenshot when a page can't be read. Empty means never.`}
          value={values.visionModel}
          onChange={(value) => update("visionModel", value)}
        />
        <ConnectionStatus test={test} />
        <div className="settings-actions">
          <button
            className="secondary-button"
            type="button"
            onClick={handleTest}
            disabled={!canTest}
          >
            Test connection
          </button>
          {saved ? (
            <span className="saved">
              <Check size={14} strokeWidth={1.5} />
              Saved
            </span>
          ) : null}
          <button className="primary-button" type="submit">
            Save
          </button>
        </div>
      </form>
      <Permissions />
      <Sound />
      <Logins />
      <ClaudeAccess status={claudeStatus} />
    </main>
  );
}

function mismatchedKeyProvider(values: SettingsValues): Provider | null {
  if (values.provider === "custom") {
    return null;
  }

  const keyProvider = providerForKey(values.apiKey);

  if (!keyProvider || keyProvider.id === values.provider) {
    return null;
  }

  return keyProvider;
}

type KeyMismatchProps = {
  keyProvider: Provider;
  onSwitch: () => void;
};

function KeyMismatch({ keyProvider, onSwitch }: KeyMismatchProps) {
  return (
    <div className="key-mismatch">
      <TriangleAlert size={14} strokeWidth={1.5} />
      <span>This key looks like it's from {keyProvider.label}.</span>
      <button type="button" className="link-button" onClick={onSwitch}>
        Switch to {keyProvider.label}
      </button>
    </div>
  );
}

function ConnectionStatus({ test }: { test: TestState }) {
  if (test.kind === "testing") {
    return (
      <p className="connection testing">
        <LoaderCircle className="spin" size={14} strokeWidth={1.5} />
        Testing connection…
      </p>
    );
  }

  if (test.kind === "connected") {
    return (
      <p className="connection connected">
        <Check size={14} strokeWidth={1.5} />
        Connected to {test.check.model} · {test.check.milliseconds} ms
      </p>
    );
  }

  if (test.kind === "failed") {
    return (
      <p className="connection failed">
        <X size={14} strokeWidth={1.5} />
        {test.message}
      </p>
    );
  }

  return null;
}

type FieldProps = {
  label: string;
  hint: string;
  value: string;
  type?: "text" | "password";
  onChange: (value: string) => void;
};

function Field({ label, hint, value, type = "text", onChange }: FieldProps) {
  return (
    <label className="field">
      <span className="field-label">{label}</span>
      <input
        className="field-input"
        type={type}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        spellCheck={false}
        autoComplete="off"
      />
      <span className="field-hint">{hint}</span>
    </label>
  );
}
