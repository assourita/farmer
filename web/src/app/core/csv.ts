export type CsvColumn<T> = {
  title: string;
  value: (row: T) => string | number | null | undefined;
};

/** CSV lu directement par Excel en français : séparateur « ; » et UTF-8 avec BOM. */
export function toCsv<T>(columns: CsvColumn<T>[], rows: T[]): string {
  const cell = (value: string | number | null | undefined): string => {
    let text = value == null ? '' : String(value);
    // Un texte commençant par = + - @ serait exécuté comme une formule (sauf nombre ou téléphone).
    if (/^[=+\-@\t\r]/.test(text) && !/^[+-]?\d[\d .,]*$/.test(text)) text = `'${text}`;
    return /[";\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
  };
  const lines = [
    columns.map((c) => cell(c.title)),
    ...rows.map((row) => columns.map((c) => cell(c.value(row)))),
  ];
  return '﻿' + lines.map((line) => line.join(';')).join('\r\n');
}

export function downloadCsv(name: string, content: string): void {
  const url = URL.createObjectURL(new Blob([content], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = `${name}-${new Date().toLocaleDateString('sv')}.csv`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
