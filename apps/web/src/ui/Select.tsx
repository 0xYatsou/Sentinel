/** Liste déroulante compacte, au style des sélecteurs segmentés. */
export function Select<T extends string>({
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
    <select
      aria-label={label}
      value={value}
      onChange={(e) => onChange(e.target.value as T)}
      className="min-h-9 max-w-full rounded-lg border border-line bg-panel px-2.5 text-sm font-medium text-text pointer-coarse:min-h-11"
    >
      {options.map((o) => (
        <option key={o} value={o}>
          {format(o)}
        </option>
      ))}
    </select>
  );
}
