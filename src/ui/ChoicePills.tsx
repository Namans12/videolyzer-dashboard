export interface ChoiceOption<T extends string> {
  value: T;
  label: string;
  hint?: string;
  disabled?: boolean;
}

export interface ChoicePillsProps<T extends string> {
  name: string;
  legend: string;
  options: ChoiceOption<T>[];
  value: T;
  onChange: (value: T) => void;
  disabled?: boolean;
}

export function ChoicePills<T extends string>({
  name, legend, options, value, onChange, disabled,
}: ChoicePillsProps<T>) {
  return (
    <div role="radiogroup" aria-label={legend} className="ui-choice-group">
      {options.map((o) => (
        <label key={o.value} className="ui-choice">
          <input
            type="radio"
            name={name}
            value={o.value}
            checked={o.value === value}
            disabled={disabled || o.disabled}
            onChange={() => onChange(o.value)}
          />
          <span className="ui-choice-face">
            <span>{o.label}</span>
            {o.hint && <span className="ui-choice-hint">{o.hint}</span>}
          </span>
        </label>
      ))}
    </div>
  );
}
