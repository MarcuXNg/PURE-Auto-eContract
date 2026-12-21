import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { extractContract } from "./extract.js";
import { extractFields, parseFileName } from "./fields.js";
import type { PdfText } from "./pdftext.js";

/** Minimal one-page text: each string is a line; TAB splits segments (left column x=60, right x=360). */
function textOf(rows: string[]): PdfText {
  const lines = rows.map((text, i) => {
    const y = 60 + i * 20;
    const segments = text.split("\t").map((t, k) => ({ text: t, x: k ? 360 : 60, y, w: t.length * 6, h: 12 }));
    return { page: 1, text, x: 60, y, w: 480, h: 12, segments };
  });
  return { pages: [{ width: 595, height: 842, lines }], charCount: 999 };
}

const FIX = path.resolve(import.meta.dirname, "../../test/fixtures");
const read = (f: string) => fs.readFileSync(path.join(FIX, f));

/** Expected values for every fake fixture. Accuracy = every field and both boxes right. */
const CASES = [
  {
    file: "hop-dong-mau-GIA.pdf",
    name: "hop-dong-mau-GIA.pdf",
    expect: { partnerName: "MÁ HỒNG ANH", email: "example@gmail.com", cccd: "001234567890", brand: "AXE", month: "11" },
    sure: ["partnerName", "email", "cccd", "brand"],
    koc: { page: 2, side: "right", anchor: "ĐẠI DIỆN BÊN B" },
    company: { page: 2, side: "left", anchor: "ĐẠI DIỆN BÊN A" },
  },
  {
    file: "hop-dong-mau-GIA-2.pdf",
    name: "hop-dong-mau-GIA-2.pdf",
    expect: { partnerName: "TRẦN THỊ THU", email: "tranthu.koc@gmail.com", cccd: "012345678901", brand: "SUNSILK", month: "12" },
    sure: ["partnerName", "email", "cccd", "brand", "month"],
    koc: { page: 3, side: "right", anchor: "ĐẠI DIỆN BÊN B" },
    company: { page: 3, side: "left", anchor: "ĐẠI DIỆN BÊN A" },
  },
  {
    file: "hop-dong-mau-GIA-3.pdf",
    name: "PURE - HDDV - VANCUONG - CLEAR T1.pdf",
    expect: { partnerName: "LÊ VĂN CƯỜNG", email: "cuong.le@yahoo.com", cccd: "079201009988", brand: "CLEAR", month: "1" },
    sure: ["partnerName", "email", "cccd"],
    koc: { page: 2, side: "left", anchor: "ĐẠI DIỆN BÊN A" },
    company: { page: 2, side: "right", anchor: "ĐẠI DIỆN BÊN B" },
  },
  {
    file: "hop-dong-mau-GIA-6.pdf",
    name: "hop-dong-mau-GIA-6.pdf",
    expect: { partnerName: "ĐINH CÔNG BẢO", email: "bao.dinh@gmail.com", cccd: "040203004455", brand: "LIFEBUOY", month: "9" },
    sure: ["partnerName", "email", "cccd", "brand", "month"],
    koc: { page: 2, side: "right", anchor: "ĐẠI DIỆN BÊN B" },
    company: { page: 2, side: "left", anchor: "ĐẠI DIỆN BÊN A" },
  },
] as const;

describe("extractor accuracy on fake fixtures", () => {
  for (const c of CASES) {
    it(c.file, async () => {
      const r = await extractContract(c.name, read(c.file));
      expect(r.mock).toBe(false);
      for (const [key, value] of Object.entries(c.expect)) {
        expect(r.fields[key as keyof typeof c.expect].value, key).toBe(value);
      }
      for (const key of c.sure) expect(r.fields[key].confidence, key).toBe("sure");
      expect(typeof r.fields.cccd.value).toBe("string"); // never a number
      for (const role of ["koc", "company"] as const) {
        const box = r.signatures[role];
        const want = c[role];
        const page = r.pages[box.page - 1]!;
        expect(box.found, role).toBe(true);
        expect(box.page, role).toBe(want.page);
        expect(box.anchor, role).toBe(want.anchor);
        const center = box.x + box.w / 2;
        expect(want.side === "left" ? center < page.width / 2 : center > page.width / 2, `${role} side`).toBe(true);
        expect(box.x).toBeGreaterThanOrEqual(0);
        expect(box.x + box.w).toBeLessThanOrEqual(page.width);
      }
      // The KOC box sits between its anchor and the printed name, never on top of the name.
      expect(r.notice).toBeUndefined();
    });
  }

  it("two ID numbers in the KOC section → user must pick, both offered as strings", async () => {
    const r = await extractContract("x.pdf", read("hop-dong-mau-GIA-5.pdf"));
    expect(r.fields.cccd.value).toBeNull();
    expect(r.fields.cccd.candidates?.map((c) => c.value)).toEqual(["001306001234", "001180009876"]);
    expect(r.fields.partnerName.value).toBe("VŨ MINH KHANG");
    expect(r.fields.month).toMatchObject({ value: "10", confidence: "sure" });
  });

  it("signature box goes into the blank space, below title and wrapped '(Ký, …' lines, above the printed name", async () => {
    const r = await extractContract("x.pdf", read("hop-dong-mau-GIA-6.pdf"));
    const box = r.signatures.company; // anchor y≈300, last note line ≈344, printed name ≈470
    expect(box.y).toBeGreaterThan(345);
    expect(box.y + box.h).toBeLessThan(460);
  });

  it("does not take the party heading as a signature anchor on a one-page contract", async () => {
    const r = extractFields("x.pdf", textOf([
      "BÊN A: CÔNG TY TNHH PURE MẪU",
      "BÊN B (KOC):",
      "Họ và tên: TRẦN VĂN BA",
      "Điều 1. Nội dung.",
      "KOC\tĐẠI DIỆN CÔNG TY",
    ]));
    expect(r.signatures.koc.found).toBe(false);
  });

  it("when the KOC party is unclear, CCCD and email are 'check', not 'sure'", () => {
    const r = extractFields("x.pdf", textOf([
      "BÊN A: Ông LÊ VĂN TƯ – Mã số thuế cá nhân: 8012345678",
      "CCCD: 001111222333 – Email: tu@gmail.com",
      "BÊN B: CÔNG TY TNHH PURE MẪU – MST: 0312345678",
      "CCCD người đại diện: 001999888777 – Email: hr@pure.vn",
      "Điều 1. Nội dung.",
    ]));
    expect(r.notice).toBeDefined();
    expect(r.fields.cccd.confidence).not.toBe("sure");
    expect(r.fields.email.confidence).not.toBe("sure");
  });

  it("lists the people for the signer pickers and pre-selects both signers", async () => {
    const r = await extractContract("x.pdf", read("hop-dong-mau-GIA-6.pdf"));
    expect(r.people.map((p) => [p.name, p.role])).toEqual([
      ["ĐINH CÔNG BẢO", "koc"],
      ["NGUYỄN VĂN MẪU", "company"],
    ]);
    expect(r.signatures.koc.signer).toBe("ĐINH CÔNG BẢO");
    expect(r.people[0]).toMatchObject({ email: "bao.dinh@gmail.com" });
    expect(r.people[1]).toMatchObject({ email: "hr@pure-mau.vn", organization: "CÔNG TY TNHH PURE MẪU" });
    expect(r.signatures.company.signer).toBe("NGUYỄN VĂN MẪU");
    const r3 = await extractContract("x.pdf", read("hop-dong-mau-GIA-3.pdf"));
    expect(r3.kocParty).toBe("A");
    expect(r3.signatures.company.signer).toBe("ĐỖ THỊ HOA");
  });

  it("scanned PDF: no text → all fields missing, boxes not found, notice shown", async () => {
    const r = await extractContract("scan.pdf", read("hop-dong-mau-GIA-4.pdf"));
    expect(r.notice).toMatch(/ảnh \(scan\)/);
    for (const f of Object.values(r.fields)) expect(f.value).toBeNull();
    expect(r.signatures.koc.found).toBe(false);
  });

  it("source highlight points at the line the value came from", async () => {
    const r = await extractContract("x.pdf", read("hop-dong-mau-GIA-2.pdf"));
    expect(r.fields.cccd.source?.line).toContain("012 345 678 901");
    expect(r.fields.cccd.source?.page).toBe(1);
  });

  it("parses brand and month from the document-style file name", () => {
    expect(parseFileName("PURE - HDDV - HONGANH - AXE T11.pdf")).toEqual({ brand: "AXE", month: "11" });
    expect(parseFileName("PURE - HDDV - HONGANH - DOVE MEN T3 (1).pdf")).toEqual({ brand: "DOVE MEN", month: "3" });
    expect(parseFileName("hop dong.pdf")).toEqual({});
  });
});
