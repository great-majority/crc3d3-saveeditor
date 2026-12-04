import { useId } from "react";

export function Help({ title, children }) {
  return <details><summary>{title}</summary><p>{children}</p></details>;
}

export function Slider({ label, value, max, onChange, display = String, children }) {
  const id = useId();
  const text = display(value);
  return (
    <div className="control">
      <div className="line"><label htmlFor={id}>{label}</label><output className="value">{text}</output></div>
      <input id={id} type="range" min={0} max={max} step={1} value={value} disabled={max === 0}
        aria-valuetext={text} onChange={event => onChange(event.target.valueAsNumber)} />
      {children}
    </div>
  );
}

export function Select({ label, value, options, onChange, children }) {
  const id = useId();
  return (
    <div className="control">
      <div className="line"><label htmlFor={id}>{label}</label></div>
      <select id={id} value={value} onChange={event => onChange(Number(event.target.value))}>
        {options.map(([number, text]) => <option key={number} value={number}>{text}</option>)}
      </select>
      {children}
    </div>
  );
}

export function NumberField({ label, value, max, onChange }) {
  const id = useId();
  return (
    <div className="control">
      <div className="line"><label htmlFor={id}>{label}</label></div>
      <input id={id} type="number" min={0} max={max} step={1} required defaultValue={String(value)}
        onChange={({ target }) => {
          if (target.validity.valid && Number.isSafeInteger(target.valueAsNumber)) onChange(target.valueAsNumber);
        }} />
    </div>
  );
}
