import { setBoxGeometry } from "../lib/form";
import { useEffect, useRef, useState, type PointerEvent as RPointerEvent, type ReactNode } from "react";
import type { PDFDocumentProxy, RenderTask } from "pdfjs-dist";
import { type Rect, type SignatureBox, boxParts } from "@pure/shared";
import { COLORS } from "../lib/pdf";

type Which = "koc" | "company";

const BASE_WIDTH = 460;

export function PdfPreview(props: {
  doc: PDFDocumentProxy;
  pages: { width: number; height: number }[];
  page: number;
  onPage: (n: number) => void;
  boxes: { koc: SignatureBox; company: SignatureBox };
  editable: boolean;
  onBoxChange?: (which: Which, box: SignatureBox) => void;
  highlight?: (Rect & { page: number }) | null;
  edited?: { koc: boolean; company: boolean };
  footer?: ReactNode;
}) {
  const { doc, pages, page, onPage, boxes, editable, onBoxChange, highlight, edited } = props;
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [zoom, setZoom] = useState(1);
  const size = pages[page - 1] ?? pages[0]!;
  const scale = (BASE_WIDTH * zoom) / size.width;

  useEffect(() => {
    let task: RenderTask | null = null;
    let cancelled = false;
    (async () => {
      const p = await doc.getPage(page);
      if (cancelled || !canvasRef.current) return;
      const dpr = window.devicePixelRatio || 1;
      const vp = p.getViewport({ scale: scale * dpr });
      const canvas = canvasRef.current;
      canvas.width = Math.floor(vp.width);
      canvas.height = Math.floor(vp.height);
      canvas.style.width = `${vp.width / dpr}px`;
      canvas.style.height = `${vp.height / dpr}px`;
      task = p.render({ canvas, viewport: vp });
      await task.promise.catch(() => undefined);
    })();
    return () => {
      cancelled = true;
      task?.cancel();
    };
  }, [doc, page, scale]);

  const drag = useRef<{
    which: Which;
    mode: "move" | "resize";
    startX: number;
    startY: number;
    box: SignatureBox;
  } | null>(null);

  const onPointerDown = (which: Which, mode: "move" | "resize") => (e: RPointerEvent<HTMLDivElement>) => {
    if (!editable) return;
    e.stopPropagation();
    (e.currentTarget.closest(".sigbox") as HTMLElement).setPointerCapture(e.pointerId);
    drag.current = {
      which,
      mode,
      startX: e.clientX,
      startY: e.clientY,
      box: boxes[which],
    };
  };
  const onPointerMove = (e: RPointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d || !onBoxChange) return;
    const dx = (e.clientX - d.startX) / scale;
    const dy = (e.clientY - d.startY) / scale;
    onBoxChange(
      d.which,
      d.mode === "move"
        ? setBoxGeometry(d.box, { x: d.box.x + dx, y: d.box.y + dy }, size)
        : setBoxGeometry(d.box, { w: d.box.w + dx, h: d.box.h + dy }, size),
    );
  };
  const onPointerUp = () => {
    drag.current = null;
  };

  const style = (r: Rect) => ({
    left: r.x * scale,
    top: r.y * scale,
    width: r.w * scale,
    height: r.h * scale,
  });

  return (
    <div className="preview">
      <div className="preview-toolbar">
        <button type="button" disabled={page <= 1} onClick={() => onPage(page - 1)}>
          ‹ Trước
        </button>
        <span>
          Trang {page} / {pages.length}
        </span>
        <button type="button" disabled={page >= pages.length} onClick={() => onPage(page + 1)}>
          Sau ›
        </button>
        <span className="spacer" />
        <button type="button" aria-label="Thu nhỏ" title="Thu nhỏ" onClick={() => setZoom((z) => Math.max(0.6, z - 0.2))}>
          −
        </button>
        <button type="button" aria-label="Phóng to" title="Phóng to" onClick={() => setZoom((z) => Math.min(2.4, z + 0.2))}>
          +
        </button>
      </div>
      <div className="preview-scroll">
        <div className="page" style={{ width: size.width * scale, height: size.height * scale }}>
          <canvas ref={canvasRef} />
          {highlight && highlight.page === page && <div className="highlight" style={style(highlight)} />}
          {(["koc", "company"] as const).map((which) => {
            const b = boxes[which];
            if (b.removed || b.page !== page) return null;
            return (
              <div
                key={which}
                className={`sigbox ${editable ? "draggable" : ""}`}
                style={{
                  ...style(b),
                  borderColor: COLORS[which],
                  color: COLORS[which],
                }}
                onPointerDown={onPointerDown(which, "move")}
                onPointerMove={onPointerMove}
                onPointerUp={onPointerUp}
                title={editable ? "Kéo để chỉnh vị trí · kéo góc ◢ để đổi kích thước" : undefined}
              >
                <div className="sigtab" style={{ background: COLORS[which] }}>
                  <strong>{which === "koc" ? "① KOC" : "② Công ty"}</strong>
                  {b.kind && <span>{b.kind === "image" ? "ảnh" : "số"}</span>}
                  {b.signer && <span className="signer-name">{b.signer}</span>}
                  {edited?.[which] ? <span>(đã sửa)</span> : null}
                </div>
                <div className="sigparts" aria-hidden="true">
                  {boxParts(b).map((p, i) => (
                    <span key={p.label} className={`sigpart${i ? " info" : ""}`}>
                      {p.label}
                    </span>
                  ))}
                </div>
                {editable && (
                  <div
                    className="resize"
                    role="presentation"
                    aria-label={`Đổi kích thước ô ${which === "koc" ? "KOC" : "Công ty"}`}
                    onPointerDown={onPointerDown(which, "resize")}
                  />
                )}
              </div>
            );
          })}
        </div>
      </div>
      <div className="legend">
        <span style={{ color: COLORS.koc }}>■ ① KOC ký</span>
        <span style={{ color: COLORS.company }}>■ ② Công ty ký</span>
        {editable && <span className="muted">Ô sai chỗ? Kéo ô để chỉnh lại, kéo góc ◢ để đổi kích thước.</span>}
      </div>
      {editable && onBoxChange && (
        <div className="move-boxes">
          {(["koc", "company"] as const)
            .filter((w) => !boxes[w].removed && boxes[w].page !== page)
            .map((w) => (
              <button
                key={w}
                type="button"
                onClick={() => {
                  const b = boxes[w];
                  const bw = Math.min(b.w, size.width * 0.45);
                  const bh = Math.min(b.h, size.height * 0.2);
                  const x = w === "company" ? size.width * 0.1 : size.width * 0.9 - bw;
                  onBoxChange(w, {
                    ...b,
                    page,
                    x,
                    y: size.height * 0.6,
                    w: bw,
                    h: bh,
                    found: false,
                    anchor: null,
                  });
                }}
              >
                Đặt ô {w === "koc" ? "① KOC" : "② Công ty"} vào trang này
              </button>
            ))}
        </div>
      )}
      {props.footer}
    </div>
  );
}
