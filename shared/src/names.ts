/** Vietnamese-aware text helpers. */

const collapse = (s: string) => s.trim().replace(/\s+/g, " ");

export function toUpperVi(name: string): string {
  return collapse(name).toLocaleUpperCase("vi");
}

/** "MÁ HỒNG ANH" -> "Má Hồng Anh" */
export function toTitleVi(name: string): string {
  return collapse(name)
    .toLocaleLowerCase("vi")
    .split(" ")
    .filter(Boolean)
    .map((w) => w.charAt(0).toLocaleUpperCase("vi") + w.slice(1))
    .join(" ");
}

/** Remove Vietnamese diacritics, including đ/Đ. */
export function stripDiacritics(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D");
}

/** Lowercase, no diacritics: used for searching. */
export function toSearchKey(s: string): string {
  return collapse(stripDiacritics(s)).toLowerCase();
}

/**
 * Name used inside the contract name: no diacritics, uppercase, no spaces, family name dropped.
 * "MÁ HỒNG ANH" -> "HONGANH". A single-word name is kept as is.
 */
export function toContractNameAscii(name: string): string {
  const words = collapse(stripDiacritics(name))
    .toUpperCase()
    .split(" ")
    .map((w) => w.replace(/[^A-Z0-9]/g, ""))
    .filter(Boolean);
  const kept = words.length > 1 ? words.slice(1) : words;
  return kept.join("");
}

/** Accepts "11", "T11", "t 11", "03" -> "11" / "3". Returns "" when not a month 1-12. */
export function normalizeMonth(input: string): string {
  const m = input.trim().match(/^t?\s*(\d{1,2})$/i);
  if (!m) return "";
  const n = Number(m[1]);
  return n >= 1 && n <= 12 ? String(n) : "";
}

export function normalizeBrand(input: string): string {
  return collapse(stripDiacritics(input)).toUpperCase();
}

/** PURE - HDDV - <TÊN KHÔNG DẤU> - <NHÃN HÀNG> T<THÁNG> */
export function buildDocumentName(parts: { nameAscii: string; brand: string; month: string }): string {
  const month = normalizeMonth(parts.month);
  const tail = [normalizeBrand(parts.brand), month ? `T${month}` : ""].filter(Boolean).join(" ");
  return ["PURE", "HDDV", parts.nameAscii.trim().toUpperCase(), tail].filter(Boolean).join(" - ");
}
