/**
 * A number with limits, typed freely. An emptied or half-typed box is only somebody still typing: the number in use stays
 * what it was, and the box shows it again when it is left. A number outside the limits becomes the nearest one then.
 * (Correcting the number on every keystroke turned "clear, type 5" into 15 lots.)
 */
import React, { useState } from 'react';

function TypedNumber({ whole, value, onChange, min, max = Infinity, onBlur, ...rest }) {
  const [text, setText] = useState(null);   // null: nobody is typing, show the number in use
  const fits = (n) => (whole ? Number.isInteger(n) : Number.isFinite(n)) && n >= min && n <= max;
  const typed = (t) => { setText(t); if (t !== '' && fits(Number(t))) onChange(Number(t)); };
  const left = (e) => {
    const n = whole ? Math.round(Number(text)) : Number(text);
    if (text && Number.isFinite(n) && !fits(Number(text))) onChange(Math.min(max, Math.max(min, n)));
    setText(null);
    if (onBlur) onBlur(e);
  };
  return <input type="number" min={min} max={Number.isFinite(max) ? max : undefined} {...rest} value={text ?? value} onChange={(e) => typed(e.target.value)} onBlur={left} />;
}

/** One with decimals. */
export const DecimalInput = ({ min = 0, ...rest }) => <TypedNumber whole={false} step="any" min={min} {...rest} />;

export default function WholeNumberInput({ min = 1, ...rest }) { return <TypedNumber whole step="1" min={min} {...rest} />; }
