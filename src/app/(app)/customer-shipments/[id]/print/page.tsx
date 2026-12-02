import { cache, type ReactNode } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { enforceDuty, requireRoles } from "@/lib/auth";
import { safeFileName } from "@/lib/file-name";
import { loadShipmentPick, type ShipmentPickLine } from "@/lib/customer-shipment-pick";
import { PrintActions } from "@/components/print/PrintActions";
import { PrintDate } from "@/components/print/PrintDate";
import { SavePickPdfButton } from "@/components/print/SavePickPdfButton";

function displayQty(n: number) {
  if (!Number.isFinite(n) || n === 0) return "";
  return String(Math.round(n));
}

function Field({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="flex gap-2 leading-tight">
      <span className="w-24 shrink-0 text-stone-500">{label}</span>
      <span>{value == null || value === "" ? "—" : value}</span>
    </div>
  );
}

/** One boxed group: gray title bar, then the body. Never splits across pages. */
function Box({
  title,
  right,
  children,
}: {
  title: ReactNode;
  right?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="print-box mt-2 rounded border border-stone-400">
      <div className="print-lot-head flex items-baseline justify-between gap-2 rounded-t border-b border-stone-400 px-2 py-0.5">
        <p className="min-w-0 text-sm font-semibold leading-tight">{title}</p>
        {right}
      </div>
      <div className="px-2 pt-1 pb-2">{children}</div>
    </section>
  );
}

function AddressBlock({ title, name, lines }: { title: string; name: string; lines: string[] }) {
  return (
    <div>
      <p className="mb-0.5 text-[10px] font-semibold tracking-wide text-stone-500 uppercase">
        {title}
      </p>
      <p className="font-medium leading-tight">{name}</p>
      {lines.length ? (
        lines.map((line, i) => (
          <p key={i} className="leading-tight">
            {line}
          </p>
        ))
      ) : (
        <p className="leading-tight text-stone-400">No address</p>
      )}
    </div>
  );
}

/** Empty squares a checker ticks after comparing the filled pick list with the goods. */
function CheckMarks() {
  return (
    <div className="space-y-2 pt-1 text-sm">
      {["Check correct", "Mistake"].map((label) => (
        <p key={label} className="flex items-center gap-2">
          <span className="inline-block h-4 w-4 border border-stone-900" aria-hidden />
          {label}
        </p>
      ))}
    </div>
  );
}

/** An empty square the picker writes in. Shown only beside a quantity above zero. */
function PickBox() {
  return (
    <span
      className="ml-1 inline-block h-3.5 w-3.5 border border-stone-900 align-middle"
      aria-hidden
    />
  );
}

function ProductLine({ line }: { line: ShipmentPickLine }) {
  const qtyAt = (sizeId: string, dropId: string) =>
    line.cells.find((cell) => cell.size_id === sizeId && cell.drop_id === dropId)?.qty ?? 0;
  const showGrid = line.sizes.length > 0 && line.cells.some((cell) => cell.qty > 0);
  const dropRows = line.hide_drop
    ? [{ id: line.drops[0]?.id ?? "", code: "" }]
    : line.drops;
  const look = [line.brand, line.color, line.item === "—" ? "" : line.item].filter(Boolean).join(" ");
  return (
    <Box
      title={
        <>
          <span>
            {line.name}
            <span className="ml-2 font-normal text-stone-700">
              {line.order_no == null ? "No order" : `Order No ${line.order_no}`}
            </span>
          </span>
          {look ? <span className="mt-0.5 block text-xs font-light text-stone-600">{look}</span> : null}
        </>
      }
      right={<p className="shrink-0 text-sm font-semibold">{line.location || "—"}</p>}
    >
      {showGrid ? (
        <table className="w-full table-fixed border-collapse text-center text-xs">
          <colgroup>
            {line.hide_drop ? null : <col className="w-[12%]" />}
            {line.sizes.map((size) => (
              <col key={size.id} />
            ))}
            <col className="w-[10%]" />
          </colgroup>
          <thead>
            <tr>
              {line.hide_drop ? null : (
                <th className="print-matrix-head border border-stone-300 px-1 py-0.5 text-left font-medium">
                  Drop
                </th>
              )}
              {line.sizes.map((size) => (
                <th
                  key={size.id}
                  className="print-matrix-head border border-stone-300 px-1 py-0.5 font-medium tabular-nums"
                >
                  {size.code}
                </th>
              ))}
              <th className="print-matrix-head border border-stone-300 px-1 py-0.5 font-medium">
                Total
              </th>
            </tr>
          </thead>
          <tbody>
            {dropRows.map((drop) => {
              const rowSum = line.sizes.reduce((sum, size) => sum + qtyAt(size.id, drop.id), 0);
              return (
                <tr key={drop.id || "none"}>
                  {line.hide_drop ? null : (
                    <th className="border border-stone-300 bg-white px-1 py-0.5 text-left font-medium">
                      {drop.code}
                    </th>
                  )}
                  {line.sizes.map((size) => {
                    const qty = qtyAt(size.id, drop.id);
                    return (
                      <td key={size.id} className="border border-stone-300 px-1 py-0.5 tabular-nums">
                        {qty > 0 ? (
                          <span className="inline-flex items-center justify-center">
                            {displayQty(qty)}
                            <PickBox />
                          </span>
                        ) : null}
                      </td>
                    );
                  })}
                  <td className="border border-stone-300 px-1 py-0.5 font-medium tabular-nums">
                    {displayQty(rowSum)}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      ) : (
        <p className="text-sm text-stone-400">No qty</p>
      )}
    </Box>
  );
}

const loadReport = cache(loadShipmentPick);

function reportFileName(report: { shipment_no: number; customer: string }) {
  return [`Pick list ${report.shipment_no}`, safeFileName(report.customer)].filter(Boolean).join(" - ");
}

/** The page title is the default file name in Save as PDF. */
export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const report = await loadReport(id);
  return { title: report ? reportFileName(report) : "Pick list" };
}

export default async function ShipmentPickPrintPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const profile = await requireRoles(["admin", "warehouse", "sales_rep"]);
  enforceDuty(profile, "shipping");
  const report = await loadReport(id);
  if (!report) notFound();

  const printedBy = profile.display_name?.trim() || "";
  const fileName = reportFileName(report);

  return (
    <>
      <PrintActions
        title={fileName}
        orderLabel={`Shipment ${report.shipment_no}`}
        vendorLabel={report.customer}
        repeatPageHead
        autoPrint={false}
      >
        <SavePickPdfButton report={report} fileName={fileName} processor={printedBy} />
      </PrintActions>
      <div className="print-report print-report-tight bg-white text-stone-900">
        <section className="print-cover">
          <p className="text-center text-3xl font-semibold tracking-tight tabular-nums">
            Shipment {report.shipment_no}
          </p>
          <div className="mt-10 grid grid-cols-2 gap-x-10 text-sm">
            <AddressBlock title="Ship to" name={report.customer} lines={report.ship_to} />
            <AddressBlock title="Bill to" name={report.customer} lines={report.bill_to} />
          </div>
          <div className="mt-10 grid grid-cols-2 gap-x-10 text-sm">
            <div>
              <p className="mb-0.5 text-[10px] font-semibold tracking-wide text-stone-500 uppercase">
                Picker
              </p>
              <p className="font-medium leading-tight">{report.picker || "—"}</p>
            </div>
            <div>
              <p className="mb-0.5 text-[10px] font-semibold tracking-wide text-stone-500 uppercase">
                Processor
              </p>
              <p className="font-medium leading-tight">{printedBy || "—"}</p>
            </div>
          </div>
        </section>
        <p className="print-first-title mb-2 text-center text-xl font-semibold tracking-tight">
          {report.company}
        </p>
        <table className="print-sheet print-sheet-whole w-full border-collapse">
          <thead>
            <tr>
              <td>
                <div className="print-page-head">
                  <span className="font-semibold tabular-nums">Shipment {report.shipment_no}</span>
                  <span>{report.customer}</span>
                  <span className="print-page-n tabular-nums" />
                </div>
              </td>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>
                <Box title="Shipment">
                  <div className="grid grid-cols-2 gap-x-6 text-xs">
                    <div className="space-y-0.5">
                      <Field label="Shipment No" value={report.shipment_no} />
                      <Field label="Customer" value={report.customer} />
                      <Field label="Picker" value={report.picker} />
                      <Field label="Priority" value={report.priority} />
                    </div>
                    <div className="space-y-0.5">
                      <Field label="Printed" value={<PrintDate label="" withTime />} />
                      <Field label="Printed by" value={printedBy || "—"} />
                    </div>
                  </div>
                  <div className="mt-2 grid grid-cols-2 gap-x-6 border-t border-stone-200 pt-1.5 text-xs">
                    <AddressBlock title="Ship to" name={report.customer} lines={report.ship_to} />
                    <AddressBlock title="Bill to" name={report.customer} lines={report.bill_to} />
                  </div>
                </Box>
              </td>
            </tr>
            {report.lines.length === 0 ? (
              <tr>
                <td>
                  <p className="mt-2 text-sm text-stone-500">No merchandise on this shipment.</p>
                </td>
              </tr>
            ) : (
              report.lines.map((line) => (
                <tr key={line.id}>
                  <td>
                    <ProductLine line={line} />
                  </td>
                </tr>
              ))
            )}
            {report.lines.length > 0 ? (
              <tr>
                <td>
                  <Box title="Summary">
                    <div className="flex items-start justify-between gap-6">
                      <CheckMarks />
                      <table className="w-64 shrink-0 border-collapse text-xs">
                        <thead>
                          <tr className="text-stone-500">
                            <th className="py-0.5 text-left font-medium">Item</th>
                            <th className="w-16 py-0.5 text-right font-medium">Qty</th>
                          </tr>
                        </thead>
                        <tbody>
                          {report.items.map((row) => (
                            <tr key={row.item} className="border-b border-stone-200">
                              <td className="py-0.5">{row.item}</td>
                              <td className="py-0.5 text-right tabular-nums">{row.qty}</td>
                            </tr>
                          ))}
                          <tr>
                            <th className="py-1 text-left text-sm font-semibold">Grand total</th>
                            <td className="py-1 text-right text-sm font-semibold tabular-nums">
                              {report.total}
                            </td>
                          </tr>
                        </tbody>
                      </table>
                    </div>
                  </Box>
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>
    </>
  );
}
