import { Icon } from "./icon";

/** Accessible live-region status message shared across forms and boards. */
export function StatusMessage({
  text,
  error = false,
  collapseWhenEmpty = false,
  className = "",
}: {
  text?: string | null;
  error?: boolean;
  collapseWhenEmpty?: boolean;
  className?: string;
}) {
  const empty = !text;
  return (
    <p
      role="status"
      aria-live="polite"
      className={empty && collapseWhenEmpty ? "sr-only" : `flex items-center gap-1.5 text-[13px] text-text-secondary ${className}`}
    >
      {error && text && <Icon name="warning-circle" size={16} className="shrink-0 text-urgency-critical" />}
      <span className={error ? "font-medium text-urgency-critical" : ""}>{text}</span>
    </p>
  );
}
