export function Segmented<T extends string>({
  label,
  options,
  value,
  onChange,
  format = (v) => v,
  describe,
  dense = false,
}: {
  label: string;
  options: readonly T[];
  value: T;
  onChange: (v: T) => void;
  format?: (v: T) => string;
  /** Nom complet d'une option abrégée, pour l'infobulle et les lecteurs d'écran. */
  describe?: (v: T) => string;
  /** Options nombreuses : largeur partagée sur téléphone. */
  dense?: boolean;
}) {
  return (
    <div
      role="radiogroup"
      aria-label={label}
      className={`flex rounded-lg bg-bg p-0.5 ${dense ? 'max-sm:w-full' : ''}`}
    >
      {options.map((o) => (
        <button
          key={o}
          type="button"
          role="radio"
          aria-checked={o === value}
          aria-label={describe?.(o)}
          title={describe?.(o)}
          onClick={() => onChange(o)}
          className={`min-h-8 rounded-md ${dense ? 'px-1.5 sm:min-w-10 sm:px-2.5 max-sm:grow' : 'min-w-10 px-2.5'} text-sm font-medium pointer-coarse:min-h-11 transition-colors ${
            o === value ? 'bg-raised text-mint' : 'text-muted hover:text-text'
          }`}
        >
          {format(o)}
        </button>
      ))}
    </div>
  );
}
