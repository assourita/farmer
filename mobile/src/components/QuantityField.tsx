import React, { useState } from 'react';
import { Label, Pair, TextBox } from '../form';
import { toNumber } from '../operations';

/** Quantité d’un produit : les œufs se saisissent en plateaux et œufs. */
export function QuantityField({
  label,
  line,
  perTray,
  value,
  onChange,
}: {
  label: string;
  line: { product_type?: string; unit?: string };
  perTray: number;
  value: number;
  onChange: (n: number) => void;
}) {
  const eggs = line.product_type === 'EGGS';
  const [main, setMain] = useState(
    value ? String(eggs ? Math.floor(value / perTray) : value).replace('.', ',') : ''
  );
  const [rest, setRest] = useState(eggs && value % perTray ? String(value % perTray) : '');
  if (!eggs) {
    return (
      <TextBox
        label={line.unit ? `${label} (${line.unit})` : label}
        keyboardType="decimal-pad"
        placeholder="0"
        value={main}
        onChangeText={(t) => {
          setMain(t);
          onChange(toNumber(t));
        }}
      />
    );
  }
  const send = (a: string, b: string) =>
    onChange(Math.round(toNumber(a)) * perTray + Math.round(toNumber(b)));
  return (
    <>
      <Label text={label} />
      <Pair>
        <TextBox
          accessibilityLabel={`${label}, plateaux`}
          keyboardType="number-pad"
          placeholder="Plateaux"
          value={main}
          onChangeText={(t) => {
            setMain(t);
            send(t, rest);
          }}
        />
        <TextBox
          accessibilityLabel={`${label}, œufs`}
          keyboardType="number-pad"
          placeholder="+ œufs"
          value={rest}
          onChangeText={(t) => {
            setRest(t);
            send(main, t);
          }}
        />
      </Pair>
    </>
  );
}
