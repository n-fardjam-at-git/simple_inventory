import { cache } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { enforceDuty, requireRoles } from "@/lib/auth";
import { safeFileName } from "@/lib/file-name";
import { BOX_ROWS, loadShipmentBoxSheet } from "@/lib/customer-shipment-boxes";
import { PrintActions } from "@/components/print/PrintActions";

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

const loadSheet = cache(loadShipmentBoxSheet);

function reportFileName(sheet: { shipment_no: number; customer: string }) {
  return [`Box list ${sheet.shipment_no}`, safeFileName(sheet.customer)].filter(Boolean).join(" - ");
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const sheet = await loadSheet(id);
  return { title: sheet ? reportFileName(sheet) : "Box list" };
}

export default async function ShipmentBoxPrintPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  enforceDuty(await requireRoles(["admin", "warehouse", "sales_rep"]), "shipping");
  const sheet = await loadSheet(id);
  if (!sheet) notFound();

  const rows = Array.from({ length: BOX_ROWS }, (_, i) => i + 1);

  return (
    <>
      <PrintActions
        title={reportFileName(sheet)}
        orderLabel={`Shipment ${sheet.shipment_no}`}
        vendorLabel={sheet.customer}
        autoPrint={false}
      />
      <div className="print-report bg-white text-stone-900">
        <div className="flex h-[9.6in] flex-col break-inside-avoid">
          <div className="shrink-0">
            <p className="text-center text-2xl font-semibold tracking-tight tabular-nums">
              Shipment {sheet.shipment_no}
            </p>
            <div className="mt-3 grid grid-cols-2 gap-x-8 text-sm">
              <AddressBlock title="Ship to" name={sheet.customer} lines={sheet.ship_to} />
              <AddressBlock title="Bill to" name={sheet.customer} lines={sheet.bill_to} />
            </div>
          </div>
          <div
            className="mt-3 grid min-h-0 flex-1 grid-cols-[4.5rem_1fr_7.5rem] border border-stone-400 text-sm"
            style={{ gridTemplateRows: `auto repeat(${BOX_ROWS}, minmax(0, 1fr))` }}
          >
            <div className="flex items-center border-r border-b border-stone-400 bg-stone-200 px-2 font-semibold">
              Box
            </div>
            <div className="flex items-center border-r border-b border-stone-400 bg-stone-200 px-2 font-semibold">
              Size
            </div>
            <div className="flex items-center border-b border-stone-400 bg-stone-200 px-2 font-semibold">
              Weight
            </div>
            {rows.map((n) => (
              <div key={n} className="contents">
                <div className="flex items-center border-r border-b border-stone-300 px-2 font-medium tabular-nums">
                  {n}
                </div>
                <div className="border-r border-b border-stone-300" />
                <div className="border-b border-stone-300" />
              </div>
            ))}
          </div>
        </div>
      </div>
    </>
  );
}
