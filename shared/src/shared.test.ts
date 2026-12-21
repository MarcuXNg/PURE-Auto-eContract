import { describe, expect, it } from "vitest";
import {
  buildDocumentName,
  cccdLast4,
  contractDataSchema,
  maskCccd,
  normalizeCccd,
  normalizeMonth,
  toContractNameAscii,
  toSearchKey,
  toTitleVi,
  toUpperVi,
  validateForm,
  type FormValues,
} from "./index.js";

describe("names", () => {
  it("builds upper and title case Vietnamese names", () => {
    expect(toUpperVi("  má hồng   anh ")).toBe("MÁ HỒNG ANH");
    expect(toTitleVi("MÁ HỒNG ANH")).toBe("Má Hồng Anh");
    expect(toTitleVi("đặng thị ước")).toBe("Đặng Thị Ước");
  });

  it("builds the ascii name without family name", () => {
    expect(toContractNameAscii("MÁ HỒNG ANH")).toBe("HONGANH");
    expect(toContractNameAscii("Đỗ Đức Đạt")).toBe("DUCDAT");
    expect(toContractNameAscii("Madonna")).toBe("MADONNA");
  });

  it("builds the document name like the user's example", () => {
    expect(buildDocumentName({ nameAscii: "HONGANH", brand: "axe", month: "T11" })).toBe(
      "PURE - HDDV - HONGANH - AXE T11",
    );
    expect(buildDocumentName({ nameAscii: "HONGANH", brand: "", month: "" })).toBe("PURE - HDDV - HONGANH");
  });

  it("normalizes months", () => {
    expect(normalizeMonth("11")).toBe("11");
    expect(normalizeMonth("t03")).toBe("3");
    expect(normalizeMonth("13")).toBe("");
    expect(normalizeMonth("abc")).toBe("");
  });

  it("search key ignores case and diacritics", () => {
    expect(toSearchKey("Má Hồng Anh")).toBe("ma hong anh");
  });
});

describe("cccd", () => {
  it("keeps leading zeros as a string", () => {
    expect(normalizeCccd("001 234.567-890")).toBe("001234567890");
    expect(cccdLast4("001234567890")).toBe("7890");
    expect(maskCccd("001234567890")).toBe("0012••••7890");
  });

  it("rejects a numeric cccd in the output schema", () => {
    const base = { document_name: "x", partner_name: "A", email: "a@b.co", signing_method: "EKYC" };
    expect(contractDataSchema.safeParse({ ...base, cccd: "001234567890" }).success).toBe(true);
    expect(contractDataSchema.safeParse({ ...base, cccd: 1234567890 }).success).toBe(false);
  });
});

describe("validateForm", () => {
  const page = { width: 595, height: 842 };
  const box = (x: number) => ({ page: 1, x, y: 500, w: 160, h: 70, anchor: "A", found: true });
  const valid: FormValues = {
    partnerName: "MÁ HỒNG ANH",
    email: "example@gmail.com",
    cccd: "001234567890",
    nameAscii: "HONGANH",
    brand: "AXE",
    month: "11",
    signatures: { koc: box(360), company: box(60) },
  };

  it("passes valid data", () => {
    expect(validateForm(valid, [page])).toEqual([]);
  });

  it("blocks short cccd, bad email, missing brand", () => {
    const issues = validateForm({ ...valid, cccd: "01234567", email: "levanc@gmail", brand: "" }, [page]);
    const errors = issues.filter((i) => i.level === "error").map((i) => i.message);
    expect(errors).toContain("CCCD phải đủ 12 số (đang có 8)");
    expect(errors).toContain("Email sai định dạng");
    expect(errors).toContain("Thiếu nhãn hàng");
  });

  it("rejects a non-ascii contract name part", () => {
    const issues = validateForm({ ...valid, nameAscii: "HỒNGANH" }, [page]);
    expect(issues).toContainEqual(expect.objectContaining({ target: "nameAscii", level: "error" }));
  });

  it("warns on overlapping boxes and invalid province code", () => {
    const issues = validateForm(
      { ...valid, cccd: "999234567890", signatures: { koc: box(100), company: box(60) } },
      [page],
    );
    expect(issues.every((i) => i.level === "warning")).toBe(true);
    expect(issues).toHaveLength(2);
  });

  it("errors when a box is outside the page", () => {
    const issues = validateForm({ ...valid, signatures: { koc: box(500), company: box(60) } }, [page]);
    expect(issues).toContainEqual(expect.objectContaining({ target: "signatureKoc", level: "error" }));
  });
});

describe("tax code validation", () => {
  it("accepts 10, 10-3 and 12 digits; warns otherwise; empty is fine", async () => {
    const { validateForm } = await import("./validate.js");
    const base = {
      partnerName: "A B", email: "a@b.vn", cccd: "001234567890", nameAscii: "B", brand: "AXE", month: "1",
      signatures: {
        koc: { page: 1, x: 10, y: 10, w: 100, h: 50, anchor: null, found: true },
        company: { page: 1, x: 300, y: 10, w: 100, h: 50, anchor: null, found: true },
      },
    };
    const pages = [{ width: 595, height: 842 }];
    const tax = (t: string) => validateForm({ ...base, taxCode: t }, pages).filter((i) => i.target === "taxCode");
    expect(tax("")).toEqual([]);
    expect(tax("0312345678")).toEqual([]);
    expect(tax("0312345678-001")).toEqual([]);
    expect(tax("001301002233")).toEqual([]);
    expect(tax("12345")).toHaveLength(1);
  });
});

describe("dates and deleted boxes", () => {
  const base = {
    partnerName: "A B", email: "a@b.vn", cccd: "001234567890", nameAscii: "B", brand: "AXE", month: "11",
    signatures: {
      koc: { page: 1, x: 10, y: 10, w: 100, h: 50, anchor: null, found: true },
      company: { page: 1, x: 300, y: 10, w: 100, h: 50, anchor: null, found: true },
    },
  };
  const pages = [{ width: 595, height: 842 }];
  it("checks dd/mm/yyyy dates and the month against the contract date", async () => {
    const { validateForm, isValidDmy } = await import("./validate.js");
    expect(isValidDmy("12/11/2026")).toBe(true);
    expect(isValidDmy("31/02/2026")).toBe(false);
    expect(isValidDmy("1/1/2026")).toBe(false);
    const t = (x: object) => validateForm({ ...base, ...x }, pages).map((i) => i.target);
    expect(t({ contractDate: "12/11/2026", birthDate: "18/01/2000" })).toEqual([]);
    expect(t({ contractDate: "" })).toEqual(["contractDate"]);
    expect(t({ contractDate: "12/10/2026" })).toEqual(["month"]);
    expect(t({ contractDate: "12/11/2026", birthDate: "2000" })).toEqual(["birthDate"]);
  });
  it("a deleted box is not checked; deleting both is an error", async () => {
    const { validateForm } = await import("./validate.js");
    const bad = { ...base.signatures.company, x: 9999, removed: true };
    expect(validateForm({ ...base, signatures: { ...base.signatures, company: bad } }, pages)).toEqual([]);
    const both = { koc: { ...base.signatures.koc, removed: true }, company: { ...base.signatures.company, removed: true } };
    expect(validateForm({ ...base, signatures: both }, pages).some((i) => i.level === "error")).toBe(true);
  });
});

describe("boxParts", () => {
  it("splits a box into the signature half and the info half, named by signature type", async () => {
    const { boxParts } = await import("./schema.js");
    const b = { x: 100, y: 50, w: 200, h: 80 };
    expect(boxParts({ ...b, kind: "image" })).toEqual([
      { label: "Chữ ký ảnh", x: 100, y: 50, w: 100, h: 80 },
      { label: "Thông tin chữ ký ảnh", x: 200, y: 50, w: 100, h: 80 },
    ]);
    expect(boxParts({ ...b, kind: "digital" }).map((p) => p.label)).toEqual(["Con dấu/Chữ ký", "Thông tin chữ ký số"]);
  });
});

describe("company tax code validation", () => {
  it("warns on a bad company code and when both codes are the same", async () => {
    const { validateForm } = await import("./validate.js");
    const base = {
      partnerName: "A B", email: "a@b.vn", cccd: "001234567890", nameAscii: "B", brand: "AXE", month: "11",
      signatures: {
        koc: { page: 1, x: 10, y: 10, w: 100, h: 50, anchor: null, found: true },
        company: { page: 1, x: 300, y: 10, w: 100, h: 50, anchor: null, found: true },
      },
    };
    const pages = [{ width: 595, height: 842 }];
    const t = (x: object) => validateForm({ ...base, ...x }, pages).map((i) => i.target);
    expect(t({ companyTaxCode: "0312345678", taxCode: "8012345678" })).toEqual([]);
    expect(t({ companyTaxCode: "0312345678-001" })).toEqual([]);
    expect(t({ companyTaxCode: "123" })).toEqual(["companyTaxCode"]);
    expect(t({ companyTaxCode: "0312345678", taxCode: "0312345678" })).toEqual(["taxCode"]);
  });
});

describe("signerAt", () => {
  it("takes the name printed just under the box, in the same column and page", async () => {
    const { signerAt } = await import("./schema.js");
    const spots = [
      { name: "NGUYỄN VĂN A", page: 2, x: 90, y: 630, w: 120, h: 12 },
      { name: "LÊ THỊ B", page: 2, x: 400, y: 630, w: 100, h: 12 },
      { name: "LÊ THỊ B", page: 1, x: 60, y: 200, w: 100, h: 12 },
    ];
    const box = { page: 2, x: 50, y: 530, w: 190, h: 76 };
    expect(signerAt(box, spots)).toBe("NGUYỄN VĂN A");
    expect(signerAt({ ...box, x: 350 }, spots)).toBe("LÊ THỊ B");
    expect(signerAt({ ...box, y: 300 }, spots)).toBeNull(); // too far above any name
    expect(signerAt({ ...box, page: 3 }, spots)).toBeNull();
  });
});
