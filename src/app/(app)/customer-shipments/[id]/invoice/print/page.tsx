import { cache, type ReactNode } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { enforceShippingOrAccounting, requireRoles } from "@/lib/auth";
import { safeFileName } from "@/lib/file-name";
import { loadShipmentInvoice } from "@/lib/customer-shipment-invoice-load";
import {
  invoiceDate,
  invoiceDescription,
  type InvoiceOrder,
  type InvoiceRow,
} from "@/lib/customer-shipment-invoice";
import { PRODUCT_TYPE } from "@/lib/product-type";
import { PrintActions } from "@/components/print/PrintActions";
import { SaveInvoicePdfButton } from "@/components/print/SaveInvoicePdfButton";

const usd = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });

function ordersText(orders: InvoiceOrder[]) {
  if (!orders.length) return "—";
  return orders
    .map((order) => (order.po_no ? `${order.order_no} · PO ${order.po_no}` : String(order.order_no)))
    .join(", ");
}

function Field({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="flex gap-2 leading-tight">
      <span className="w-28 shrink-0 text-stone-500">{label}</span>
      <span>{value == null || value === "" ? "—" : value}</span>
    </div>
  );
}

function Box({ title, children }: { title: ReactNode; children: ReactNode }) {
  return (
    <section className="print-box mt-2 rounded border border-stone-400">
      <div className="print-lot-head flex items-baseline justify-between gap-2 rounded-t border-b border-stone-400 px-2 py-0.5">
        <p className="min-w-0 text-sm font-semibold leading-tight">{title}</p>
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

function InvoiceLine({ row }: { row: InvoiceRow }) {
  return (
    <div className="grid grid-cols-[12%_1fr_16%_16%] gap-2 border-b border-stone-200 py-0.5 text-xs">
      <span className="text-right tabular-nums">{row.qty}</span>
      <span>{invoiceDescription(row)}</span>
      <span className="text-right tabular-nums">{usd.format(row.price)}</span>
      <span className="text-right font-semibold tabular-nums">{usd.format(row.extended)}</span>
    </div>
  );
}

const loadReport = cache(loadShipmentInvoice);

function reportFileName(report: { shipment_no: number; customer: string }) {
  return [`Invoice ${report.shipment_no}`, safeFileName(report.customer)].filter(Boolean).join(" - ");
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const report = await loadReport(id);
  return { title: report ? reportFileName(report) : "Invoice" };
}

export default async function ShipmentInvoicePrintPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  enforceShippingOrAccounting(await requireRoles(["admin", "warehouse", "sales_rep"]));
  const report = await loadReport(id);
  if (!report) notFound();

  const { summary } = report;
  const fileName = reportFileName(report);
  const line = "border-b border-stone-200";
  const chargeAt = report.rows.findIndex((row) => row.type !== PRODUCT_TYPE.merchandise);

  return (
    <>
      <PrintActions
        title={fileName}
        orderLabel={`Invoice ${report.shipment_no}`}
        vendorLabel={report.customer}
        repeatPageHead
        marginPageNumbers
        autoPrint={false}
      >
        <SaveInvoicePdfButton report={report} fileName={fileName} />
      </PrintActions>
      <div className="print-report print-report-tight bg-white text-stone-900">
        <div className="print-first-title mb-2">
          <p className="text-center text-xl font-semibold tracking-tight">{report.company}</p>
          <p className="text-right text-xs">
            <span className="text-stone-500">Date shipped </span>
            <span className="tabular-nums">{invoiceDate(report.date_shipped)}</span>
          </p>
        </div>
        <table className="print-sheet print-sheet-whole w-full border-collapse">
          <thead>
            <tr>
              <td>
                <div className="print-page-head">
                  <span className="font-semibold tabular-nums">Invoice {report.shipment_no}</span>
                  <span>{report.customer}</span>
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
                      <Field label="Customer" value={report.customer} />
                      <Field label="Terms" value={report.terms} />
                      <Field label="Shipping method" value={report.shipping_method} />
                      <Field label="Orders" value={ordersText(report.orders)} />
                    </div>
                    <div className="space-y-0.5">
                      <Field label="Shipment No" value={report.shipment_no} />
                      {report.sage_invoice_no ? (
                        <Field label="Sage invoice" value={report.sage_invoice_no} />
                      ) : null}
                    </div>
                  </div>
                  <div className="mt-2 grid grid-cols-2 gap-x-6 border-t border-stone-200 pt-1.5 text-xs">
                    <AddressBlock title="Ship to" name={report.customer} lines={report.ship_to} />
                    <AddressBlock title="Bill to" name={report.customer} lines={report.bill_to} />
                  </div>
                </Box>
              </td>
            </tr>
            <tr>
              <td>
                <div className="mt-3 grid grid-cols-[12%_1fr_16%_16%] gap-2 border-b border-stone-400 pb-0.5 text-xs font-medium text-stone-500">
                  <span className="text-right">Qty</span>
                  <span>Description</span>
                  <span className="text-right">Price</span>
                  <span className="text-right">Extended</span>
                </div>
              </td>
            </tr>
            {report.rows.length === 0 ? (
              <tr>
                <td>
                  <p className="mt-2 text-sm text-stone-500">Nothing on this shipment.</p>
                </td>
              </tr>
            ) : (
              report.rows.map((row, index) => (
                <tr key={`${row.type}:${row.name}:${row.price}:${row.large}:${index}`}>
                  <td>
                    {chargeAt > 0 && index === chargeAt ? (
                      <p className="mt-2 text-xs font-semibold text-stone-500">Charges</p>
                    ) : null}
                    <InvoiceLine row={row} />
                  </td>
                </tr>
              ))
            )}
            <tr>
              <td>
                <div className="print-summary">
                  <Box title="Summary">
                    <table className="ml-auto w-[60%] border-collapse text-xs">
                      <tbody>
                        {summary.items.map((row) => (
                          <tr key={row.item} className={line}>
                            <td className="w-12 py-0.5 text-right tabular-nums">{row.units}</td>
                            <td className="py-0.5 pl-2">{row.item}</td>
                            <td className="py-0.5 text-right tabular-nums">{usd.format(row.amount)}</td>
                          </tr>
                        ))}
                        <tr className={`${line} font-semibold`}>
                          <td className="w-12 py-0.5 text-right tabular-nums">{summary.units}</td>
                          <td className="py-0.5 pl-2">Total quantity</td>
                          <td className="py-0.5 text-right tabular-nums">
                            {usd.format(summary.merchandise)}
                          </td>
                        </tr>
                        <tr className={line}>
                          <td />
                          <td className="py-0.5 pl-2">Surcharges</td>
                          <td className="py-0.5 text-right tabular-nums">
                            {usd.format(summary.surcharge)}
                          </td>
                        </tr>
                        <tr className={line}>
                          <td />
                          <td className="py-0.5 pl-2">Freight</td>
                          <td className="py-0.5 text-right tabular-nums">
                            {usd.format(summary.freight)}
                          </td>
                        </tr>
                        <tr>
                          <td />
                          <th className="py-1 pl-2 text-left text-sm font-semibold">Grand total</th>
                          <td className="py-1 text-right text-sm font-semibold tabular-nums">
                            {usd.format(summary.total)}
                          </td>
                        </tr>
                      </tbody>
                    </table>
                  </Box>
                </div>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </>
  );
}
