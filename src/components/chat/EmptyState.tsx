const suggestions = ["Find the account settings", "Search this site for…", "Open the help page"];

type EmptyStateProps = {
  onPick: (text: string) => void;
};

export function EmptyState({ onPick }: EmptyStateProps) {
  return (
    <div className="empty">
      <p className="empty-title">
        The web, <span className="accent">remembered.</span>
      </p>
      <p className="empty-text">Tell Waymark what to do on this page.</p>
      <div className="suggestions">
        {suggestions.map((suggestion) => (
          <button
            key={suggestion}
            type="button"
            className="suggestion"
            onClick={() => onPick(suggestion)}
          >
            {suggestion}
          </button>
        ))}
      </div>
      <p className="empty-hint">
        Debug commands after reading the page: <code>click 3</code> · <code>type 5 shirt</code> ·{" "}
        <code>select 7 M</code> · <code>press enter</code> · <code>scroll down</code> ·{" "}
        <code>goto example.com</code>. Chain them with <code>;</code>
      </p>
    </div>
  );
}
