import type { ReactNode } from "react";
import { toTitleVi, toUpperVi } from "@pure/shared";
import { CopyButton } from "./CopyButton";
import type { Session } from "../lib/form";

/** Who signs this contract, as read from the PDF: signer 1 = KOC, signer 2 = company. Every value copyable. */
/** `companyTaxSlot`: an editable company tax code field shown under signer 2 (result screen); read-only otherwise. */
export function PartiesPanel({ session, companyTaxSlot }: { session: Session; companyTaxSlot?: ReactNode }) {
  const { form, result } = session;
  const people = result.people ?? [];
  const kocParty = result.kocParty ?? "B";
  const companyParty = kocParty === "A" ? "B" : "A";
  const companySigner = form.signatures.company.signer?.trim() ?? "";
  const companyPerson =
    people.find((p) => p.name === companySigner) ?? people.find((p) => p.role === "company") ?? null;
  const companyOrg = people.find((p) => p.role === "company" && p.organization)?.organization ?? null;

  const rows: { title: string; items: [string, string | null | undefined][] }[] = [
    {
      title: `Người ký 1 – KOC (Bên ${kocParty})`,
      items: [
        ["Họ tên", toUpperVi(form.partnerName)],
        ["Họ tên (hoa chữ đầu)", toTitleVi(form.partnerName)],
        ["Ngày sinh", form.birthDate.trim()],
        ["Email", form.email.trim()],
        ["Mã số thuế", form.taxCode.replace(/\s/g, "")],
        ["Tên kênh", form.channelName.trim()],
        ["Link kênh", form.channelLink.trim()],
      ],
    },
    {
      title: `Người ký 2 – Công ty (Bên ${companyParty})`,
      items: [
        ["Công ty", companyOrg],
        ["Người đại diện ký", companySigner ? toUpperVi(companySigner) : null],
        ["Chức danh", people.find((p) => p.role === "company" && p.title)?.title],
        ["Email", companyPerson?.email],
        ...(companyTaxSlot
          ? []
          : ([["Mã số thuế công ty", form.companyTaxCode.replace(/\s/g, "")]] as [string, string][])),
      ],
    },
  ];

  return (
    <div className="parties">
      <h4>Các bên ký trong hợp đồng</h4>
      {rows.map((r) => (
        <div key={r.title} className="party">
          <div className="party-title">{r.title}</div>
          {r.items.map(([label, value]) => (
            <div key={label} className="party-item">
              <span className="muted small">{label}</span>
              <strong className={value ? "" : "muted"}>{value || "(không đọc được trong PDF – gõ tay)"}</strong>
              {value ? <CopyButton value={value} /> : <span />}
            </div>
          ))}
          {r.title.startsWith("Người ký 2") && companyTaxSlot}
        </div>
      ))}
    </div>
  );
}
