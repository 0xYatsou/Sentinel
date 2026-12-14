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
    <div role="radiogroup" aria-label={label} className="flex rounded-lg bg-bg p-0.5">
      {options.map((o) => (
        <button
          key={o}
          type="button"
          role="radio"
          aria-checked={o === value}
          onClick={() => onChange(o)}
          className={`min-h-8 min-w-10 rounded-md px-2.5 text-sm font-medium pointer-coarse:min-h-11 transition-colors ${
            o === value ? 'bg-raised text-mint' : 'text-muted hover:text-text'
          }`}
        >
          {format(o)}
        </button>
      ))}
    </div>
  );
}
