import { z } from "zod";

/** CCCD is ALWAYS a string of exactly 12 digits. Never convert to number (leading zeros matter). */
export const CCCD_REGEX = /^\d{12}$/;

export const confidenceSchema = z.enum(["sure", "check", "missing"]);
export type Confidence = z.infer<typeof confidenceSchema>;

/** Rectangle in PDF points, origin at the TOP-LEFT of the page. */
export const rectSchema = z.object({
  x: z.number(),
  y: z.number(),
  w: z.number().positive(),
  h: z.number().positive(),
});
export type Rect = z.infer<typeof rectSchema>;

export const sourceSchema = z.object({
  page: z.number().int().min(1),
  bbox: rectSchema,
  line: z.string(),
});
export type Source = z.infer<typeof sourceSchema>;

export const candidateSchema = z.object({
  value: z.string(),
  label: z.string(),
  source: sourceSchema,
});
export type Candidate = z.infer<typeof candidateSchema>;

export const fieldSchema = z.object({
  value: z.string().nullable(),
  confidence: confidenceSchema,
  /** Why confidence is not "sure" (shown to the user). */
  note: z.string().optional(),
  source: sourceSchema.optional(),
  candidates: z.array(candidateSchema).optional(),
});
export type Field = z.infer<typeof fieldSchema>;

export const signatureBoxSchema = rectSchema.extend({
  page: z.number().int().min(1),
  /** Anchor phrase the box was placed under, e.g. "ĐẠI DIỆN BÊN B". null when not found. */
  anchor: z.string().nullable(),
  found: z.boolean(),
  /** Who signs in this box (a name from `people`, or typed). */
  signer: z.string().nullable().optional(),
  /** true once the user picked the signer by hand: moving the box then keeps it. */
  signerManual: z.boolean().optional(),
  /** MobiFone eContract field type: "image" = chữ ký ảnh (eKYC), "digital" = chữ ký số (con dấu + chữ ký). */
  kind: z.enum(["image", "digital"]).optional(),
  /** true = the user deleted this box: not drawn, not exported, not in copy-all/JSON. */
  removed: z.boolean().optional(),
});
export const SIGNATURE_KIND_LABEL = { image: "Chữ ký ảnh", digital: "Chữ ký số (con dấu + chữ ký)" } as const;
export type SignatureBox = z.infer<typeof signatureBoxSchema>;
export type BoxKey = "koc" | "company";
export type NameSpot = { name: string; page: number; x: number; y: number; w: number; h: number };

/**
 * The name printed just under a signature box (same page, overlapping the box's column, at most ~110 pt below its
 * bottom edge, or inside its lower part). null when there is none.
 */
export function signerAt(b: Pick<SignatureBox, "page" | "x" | "y" | "w" | "h">, spots: NameSpot[]): string | null {
  let best: { name: string; d: number } | null = null;
  for (const s of spots) {
    if (s.page !== b.page) continue;
    const overlap = Math.min(b.x + b.w, s.x + s.w) - Math.max(b.x, s.x);
    if (overlap < Math.min(s.w, b.w) * 0.3) continue;
    const d = s.y - (b.y + b.h); // gap below the box (negative = inside its lower half)
    if (d < -b.h / 2 || d > 110) continue;
    if (!best || Math.abs(d) < best.d) best = { name: s.name, d: Math.abs(d) };
  }
  return best?.name ?? null;
}

/** The two parts inside a signature box, as MobiFone eContract names them per signature type. */
export const BOX_PART_LABELS = {
  image: ["Chữ ký ảnh", "Thông tin chữ ký ảnh"],
  digital: ["Con dấu/Chữ ký", "Thông tin chữ ký số"],
} as const;

export interface BoxPart {
  label: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * Split a box into [signature part, info part]: left half = the signature (image, or stamp + signature),
 * right half = the signature information. No signature type chosen yet = labelled as image.
 */
export function boxParts(b: Pick<SignatureBox, "x" | "y" | "w" | "h" | "kind">): [BoxPart, BoxPart] {
  const [sign, info] = BOX_PART_LABELS[b.kind ?? "image"];
  const half = b.w / 2;
  return [
    { label: sign, x: b.x, y: b.y, w: half, h: b.h },
    { label: info, x: b.x + half, y: b.y, w: b.w - half, h: b.h },
  ];
}
/** The boxes the user kept (not deleted), in order KOC, company. */
export const activeBoxKeys = (s: { koc: SignatureBox; company: SignatureBox }): BoxKey[] =>
  (["koc", "company"] as const).filter((k) => !s[k].removed);

/** A person named in the contract (party sections or under a signature anchor). */
export const personSchema = z.object({
  name: z.string(),
  party: z.enum(["A", "B"]).nullable(),
  role: z.enum(["koc", "company"]).nullable(),
  /** e.g. "Bên B – KOC", "Bên A – đại diện công ty" */
  label: z.string(),
  /** Job title printed with the name in the signature block, e.g. "Giám đốc". */
  title: z.string().nullable().optional(),
  /** Email written in this person's party section. */
  email: z.string().nullable().optional(),
  /** Company name for the company party ("CÔNG TY TNHH …"). */
  organization: z.string().nullable().optional(),
  source: sourceSchema.optional(),
});
export type Person = z.infer<typeof personSchema>;

export const FIELD_KEYS = [
  "partnerName",
  "birthDate",
  "email",
  "cccd",
  "taxCode",
  "companyTaxCode",
  "contractDate",
  "channelLink",
  "channelName",
  "brand",
  "month",
] as const;
export type FieldKey = (typeof FIELD_KEYS)[number];

export const extractResultSchema = z.object({
  fileName: z.string(),
  pageCount: z.number().int().min(1),
  pages: z.array(z.object({ width: z.number(), height: z.number() })),
  ocr: z.boolean(),
  /** true while extraction is a UI placeholder (before real PDF parsing exists). */
  mock: z.boolean(),
  /** Message for the user about the whole document (e.g. scanned PDF, unsure which party is the KOC). */
  notice: z.string().optional(),
  /** Which party (A or B) is the KOC. */
  kocParty: z.enum(["A", "B"]).default("B"),
  /** Everyone the app could name, for the "Người ký" pickers. */
  people: z.array(personSchema).default([]),
  /** Where each known person's name is printed in the PDF (viewport points), to pick the signer under a box. */
  nameSpots: z
    .array(z.object({ name: z.string(), page: z.number().int().min(1), x: z.number(), y: z.number(), w: z.number(), h: z.number() }))
    .default([]),
  /** The whole contract as structured data (all values read from the PDF; null = not found). */
  contract: z.record(z.string(), z.unknown()).optional(),
  fields: z.object({
    partnerName: fieldSchema,
    email: fieldSchema,
    cccd: fieldSchema,
    brand: fieldSchema,
    month: fieldSchema,
    /** KOC's tax code (Mã số thuế). Optional in a contract: missing is not an error. */
    taxCode: fieldSchema.default({ value: null, confidence: "missing" }),
    /** Company's tax code (10 digits, or 10-3 for a branch), read from the company's section only. */
    companyTaxCode: fieldSchema.default({ value: null, confidence: "missing" }),
    /** Name without accents from the uploaded file name ("PURE - HDDV - HONGANH - AXE T11.pdf"); null = build from the name. */
    nameAscii: fieldSchema.default({ value: null, confidence: "missing" }),
    /** Collaborator's channel link (TikTok, YouTube, …) written in the contract or attached as a hyperlink. */
    channelLink: fieldSchema.default({ value: null, confidence: "missing" }),
    /** Channel name ("Tên kênh: …"), or the @handle from the link. */
    channelName: fieldSchema.default({ value: null, confidence: "missing" }),
    /** KOC's date of birth, dd/mm/yyyy. */
    birthDate: fieldSchema.default({ value: null, confidence: "missing" }),
    /** Contract date ("… lập ngày 12 tháng 11 năm 2026 …"), dd/mm/yyyy. */
    contractDate: fieldSchema.default({ value: null, confidence: "missing" }),
  }),
  signatures: z.object({ koc: signatureBoxSchema, company: signatureBoxSchema }),
});
export type ExtractResult = z.infer<typeof extractResultSchema>;

/** Final data the user copies into MobiFone eContract. */
export const contractDataSchema = z.object({
  document_name: z.string().min(1),
  partner_name: z.string().min(1),
  email: z.email(),
  cccd: z.string().regex(CCCD_REGEX),
  signing_method: z.literal("EKYC"),
});
export type ContractData = z.infer<typeof contractDataSchema>;

export const historyInputSchema = z.object({
  fileName: z.string().min(1).max(255),
  partnerName: z.string().min(1).max(255),
  documentName: z.string().min(1).max(255),
  /** Only the last 4 digits. The full CCCD is never sent to the server for storage. */
  cccdLast4: z.string().regex(/^\d{4}$/),
  editedFields: z.array(z.string().max(40)).max(20),
});
export type HistoryInput = z.infer<typeof historyInputSchema>;

export interface HistoryEntry extends HistoryInput {
  id: number;
  createdAt: string;
}

export const settingsSchema = z.object({ autoUpdate: z.boolean() });
export type Settings = z.infer<typeof settingsSchema>;

/** One-click update ("Cập nhật ngay"): state written by the update helper in data/.updater/status.json. */
export const UPDATE_STATES = ["idle", "queued", "pulling", "restarting", "done", "failed", "rolled-back"] as const;
export type UpdateState = (typeof UPDATE_STATES)[number];
export const updaterFileSchema = z.object({
  state: z.enum(UPDATE_STATES),
  message: z.string().max(300).default(""),
  from: z.string().max(40).default(""),
  to: z.string().max(40).default(""),
  id: z.string().max(40).default(""),
  at: z.number().default(0),
});
export interface UpdateStatus {
  /** The helper is running (or busy updating) – the "Cập nhật ngay" button can be offered. */
  available: boolean;
  state: UpdateState;
  message: string;
  from: string;
  to: string;
  /** Id of the request this status belongs to (the one returned by POST /api/update/apply). */
  id: string;
}

export interface LogStats {
  files: number;
  bytes: number;
  oldest: string | null;
  retentionDays: number;
}

export const LOG_RETENTION_DAYS = 30;
export const HISTORY_RETENTION_MONTHS = 12;
export const MAX_UPLOAD_BYTES = 20 * 1024 * 1024;
