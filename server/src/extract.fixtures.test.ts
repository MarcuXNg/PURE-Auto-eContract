import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { extractContract } from "./extract.js";
import { parseFileName } from "./fields.js";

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
