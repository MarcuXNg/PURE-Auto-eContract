import { useState } from "react";
import type { PDFDocumentProxy } from "pdfjs-dist";
import type { SignatureBox } from "@pure/shared";
import { captureSignatureArea, copyImage, downloadBlob } from "../lib/pdf";

/** "Chụp vùng 2 ô ký": copy the cropped image to the clipboard, or download it. */
export function SignatureShot(props: {
  doc: PDFDocumentProxy;
  boxes: { koc: SignatureBox; company: SignatureBox };
  fileBase: string;
}) {
  const [state, setState] = useState<"idle" | "busy" | "copied" | "failed">("idle");
  const [error, setError] = useState(false);
  const copy = async () => {
    setState("busy");
    setError(false);
    try {
      const blob = await captureSignatureArea(props.doc, props.boxes);
      setState((await copyImage(blob)) ? "copied" : "failed");
    } catch {
      setState("idle");
      setError(true);
      return;
    }
    setTimeout(() => setState("idle"), 2500);
  };
  const save = async () => {
    setError(false);
    try {
      const blob = await captureSignatureArea(props.doc, props.boxes);
      downloadBlob(blob, `${props.fileBase.replace(/[^\p{L}\p{N} _-]/gu, "").trim() || "o-ky"} - vung o ky.png`);
    } catch {
      setError(true);
    }
  };
  return (
    <div className="shot">
      <button type="button" className={state === "copied" ? "copy copied" : ""} onClick={copy} disabled={state === "busy"}>
        {state === "copied" ? "Đã copy ảnh ✓" : state === "failed" ? "Không copy được – bấm Tải" : "📷 Copy ảnh vùng 2 ô ký"}
      </button>
      <button type="button" onClick={save}>
        ⬇ Tải ảnh vùng 2 ô ký
      </button>
      {error && <span className="msg msg-error">Không chụp được trang này. Thử thu nhỏ 🔍 rồi bấm lại.</span>}
    </div>
  );
}
