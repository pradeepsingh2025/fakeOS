// src/utils/display.ts
import { c } from './colors';

export function banner(title: string): void {
  const width = 56;
  const line  = '─'.repeat(width);
  const pad   = Math.floor((width - title.length) / 2);
  const label = ' '.repeat(pad) + title;
  console.log(`\n${c.cyan}${c.bold}┌${line}┐${c.reset}`);
  console.log(`${c.cyan}${c.bold}│${c.reset}${c.bold}${label.padEnd(width)}${c.reset}${c.cyan}${c.bold}│${c.reset}`);
  console.log(`${c.cyan}${c.bold}└${line}┘${c.reset}\n`);
}

export function section(title: string): void {
  console.log(`\n${c.bold}${c.yellow}▶ ${title}${c.reset}`);
  console.log(`${c.dim}${'─'.repeat(50)}${c.reset}`);
}

export function sleep(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms));
}

// A simple progress bar
export function progressBar(value: number, max: number, width = 20, color = c.green): string {
  const filled = Math.round((value / max) * width);
  const bar = color + '█'.repeat(filled) + c.dim + '░'.repeat(width - filled) + c.reset;
  return `[${bar}]`;
}

// Visual memory row — shows byte blocks as colored cells
export function memoryRow(label: string, blocks: { label: string; color: string; size: number }[]): void {
  let row = `  ${c.bold}${label.padEnd(10)}${c.reset} │ `;
  for (const b of blocks) {
    const cell = b.label.substring(0, Math.max(1, b.size)).padEnd(b.size);
    row += b.color + cell + c.reset;
  }
  row += ' │';
  console.log(row);
}

export function printTable(headers: string[], rows: string[][]): void {
  const widths = headers.map((h, i) =>
    Math.max(h.length, ...rows.map(r => (r[i] ?? '').length))
  );
  const sep = widths.map(w => '─'.repeat(w + 2)).join('┼');
  const fmt = (row: string[]) =>
    row.map((cell, i) => ` ${cell.padEnd(widths[i])} `).join('│');

  console.log(`${c.dim}┌${widths.map(w => '─'.repeat(w + 2)).join('┬')}┐${c.reset}`);
  console.log(`${c.dim}│${c.reset}${c.bold}${fmt(headers)}${c.reset}${c.dim}│${c.reset}`);
  console.log(`${c.dim}├${sep}┤${c.reset}`);
  for (const row of rows) {
    console.log(`${c.dim}│${c.reset}${fmt(row)}${c.dim}│${c.reset}`);
  }
  console.log(`${c.dim}└${widths.map(w => '─'.repeat(w + 2)).join('┴')}┘${c.reset}`);
}
