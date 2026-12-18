import { useEffect, useReducer } from 'react';
import { getMeta, setMeta } from './db';

/**
 * « Grande écriture » : textes et pictogrammes agrandis pour les employés qui
 * lisent peu ou travaillent au soleil. Réglage local au téléphone.
 */
let large = false;
const listeners = new Set<() => void>();

const emit = () => listeners.forEach((fn) => fn());

export async function loadTextScale() {
  large = (await getMeta('text_large')) === '1';
  emit();
}

export async function setLargeText(on: boolean) {
  large = on;
  await setMeta('text_large', on ? '1' : '0');
  emit();
}

export function useLargeText(): boolean {
  const [, force] = useReducer((x: number) => x + 1, 0);
  useEffect(() => {
    listeners.add(force);
    return () => {
      listeners.delete(force);
    };
  }, []);
  return large;
}

/** Taille agrandie (×1,3) quand la grande écriture est active. */
export const fs = (size: number, on: boolean) => (on ? Math.round(size * 1.3) : size);
