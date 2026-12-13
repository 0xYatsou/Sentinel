export function Segmented<T extends string>({
  label,
  options,
  value,
  onChange,
  format = (v) => v,
}: {
  label: string;
  options: readonly T[];
  value: T;
  onChange: (v: T) => void;
  format?: (v: T) => string;
}) {
  return (
    <div
      role="radiogroup"
      aria-label={label}
      className="flex overflow-hidden rounded-lg border border-line"
    >
      {options.map((o) => (
        <button
          key={o}
          type="button"
          role="radio"
          aria-checked={o === value}
          onClick={() => onChange(o)}
          className={`min-h-9 min-w-11 px-2.5 text-sm font-medium pointer-coarse:min-h-11 transition-colors ${
            o === value ? 'bg-mint/15 text-mint' : 'text-muted hover:text-text'
          }`}
        >
          {format(o)}
        </button>
      ))}
    </div>
  );
}
