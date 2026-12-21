/** CCCD helpers. Values stay strings end to end. */

/** Remove spaces, dots and dashes users or PDFs put between digits. */
export function normalizeCccd(input: string): string {
  return input.replace(/[\s.\-]/g, "");
}

/** "001234567890" -> "0012••••7890" */
export function maskCccd(cccd: string): string {
  const c = normalizeCccd(cccd);
  if (c.length <= 8) return "•".repeat(c.length);
  return `${c.slice(0, 4)}${"•".repeat(c.length - 8)}${c.slice(-4)}`;
}

export function cccdLast4(cccd: string): string {
  return normalizeCccd(cccd).slice(-4);
}

/** First 3 digits are the province/city code: 001-096. */
export function hasValidProvinceCode(cccd: string): boolean {
  const code = Number(normalizeCccd(cccd).slice(0, 3));
  return code >= 1 && code <= 96;
}
