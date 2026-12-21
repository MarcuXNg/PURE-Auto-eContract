import { describe, expect, it } from "vitest";
import type { SignatureBox } from "@pure/shared";
import { setBoxGeometry, syncKocSigner, type Form } from "./form";

const page = { width: 595, height: 842 };
const box = (b: Partial<SignatureBox>): SignatureBox => ({ page: 1, x: 445, y: 100, w: 150, h: 60, anchor: null, found: true, ...b });

describe("setBoxGeometry", () => {
  it("resizing keeps the top-left corner and stops at the page edge", () => {
    const r = setBoxGeometry(box({}), { w: 250 }, page);
    expect(r.x).toBe(445);
    expect(r.w).toBe(150);
    const r2 = setBoxGeometry(box({ x: 100 }), { w: 250, h: 2000 }, page);
    expect(r2).toMatchObject({ x: 100, w: 250, y: 100, h: 742 });
  });
  it("moving clamps inside the page; minimum size enforced", () => {
    expect(setBoxGeometry(box({}), { x: 5000, y: -10 }, page)).toMatchObject({ x: 445, y: 0 });
    expect(setBoxGeometry(box({}), { w: 1, h: 1 }, page)).toMatchObject({ w: 20, h: 15 });
  });
});

describe("syncKocSigner", () => {
  const form = (name: string, signer: string | null): Form => ({
    partnerName: name,
    email: "",
    cccd: "",
    brand: "",
    month: "",
    nameAsciiOverride: null,
    signatures: { koc: box({ signer }), company: box({ signer: "X" }) },
  });
  it("follows the corrected partner name", () => {
    expect(syncKocSigner(form("CỘNG TÁC VIÊN", "CỘNG TÁC VIÊN"), form("Hoàng Thị Giả", "CỘNG TÁC VIÊN")).signatures.koc.signer).toBe("HOÀNG THỊ GIẢ");
    expect(syncKocSigner(form("", null), form("Lê Ba", null)).signatures.koc.signer).toBe("LÊ BA");
  });
  it("keeps a different signer the user picked", () => {
    expect(syncKocSigner(form("A B", "KHÁC NGƯỜI"), form("A C", "KHÁC NGƯỜI")).signatures.koc.signer).toBe("KHÁC NGƯỜI");
  });
});
