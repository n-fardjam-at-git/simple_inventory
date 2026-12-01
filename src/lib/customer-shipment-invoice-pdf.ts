import {
  invoiceDate,
  invoiceDescription,
  type InvoiceRow,
  type ShipmentInvoiceReport,
} from "@/lib/customer-shipment-invoice";
import { PRODUCT_TYPE } from "@/lib/product-type";

type Rgb = [number, number, number];

const PAGE_W = 612;
const PAGE_H = 792;
const MARGIN_X = 36;
const MARGIN_TOP = 36;
const MARGIN_BOTTOM = 47;

const INK: Rgb = [28, 25, 23];
const MUTED: Rgb = [120, 113, 108];
const RULE: Rgb = [214, 211, 209];
const BAR: Rgb = [231, 229, 228];
const BORDER: Rgb = [168, 162, 158];

const usd = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });

function ordersText(report: ShipmentInvoiceReport) {
  if (!report.orders.length) return "-";
  return report.orders
    .map((order) => (order.po_no ? `${order.order_no} · PO ${order.po_no}` : String(order.order_no)))
    .join(", ");
}

/** Downloads the invoice as `{fileName}.pdf`. Same rows as the print page. */
export async function saveShipmentInvoicePdf(report: ShipmentInvoiceReport, fileName: string) {
  const { jsPDF } = await import("jspdf");
  const doc = new jsPDF({ unit: "pt", format: "letter" });
  doc.setProperties({ title: fileName });
  const contentW = PAGE_W - MARGIN_X * 2;
  let y = MARGIN_TOP;

  type TextOpts = { size?: number; bold?: boolean; color?: Rgb; align?: "left" | "center" | "right" };

  function text(value: string, x: number, baseline: number, opts: TextOpts = {}) {
    const { size = 8, bold = false, color = INK, align = "left" } = opts;
    doc.setFont("helvetica", bold ? "bold" : "normal");
    doc.setFontSize(size);
    doc.setTextColor(color[0], color[1], color[2]);
    doc.text(value, x, baseline, { align });
  }

  function width(value: string, size: number, bold = false) {
    doc.setFont("helvetica", bold ? "bold" : "normal");
    doc.setFontSize(size);
    return doc.getTextWidth(value);
  }

  function wrap(value: string, maxW: number, size: number, bold = false) {
    doc.setFont("helvetica", bold ? "bold" : "normal");
    doc.setFontSize(size);
    return doc.splitTextToSize(value, Math.max(20, maxW)) as string[];
  }

  function hLine(x1: number, x2: number, yy: number, color: Rgb, weight: number) {
    doc.setDrawColor(color[0], color[1], color[2]);
    doc.setLineWidth(weight);
    doc.line(x1, yy, x2, yy);
  }

  const qtyW = 46;
  const priceW = 72;
  const extW = 78;
  const descX = MARGIN_X + qtyW;
  const descW = contentW - qtyW - priceW - extW;

  function pageHead() {
    text(`Invoice ${report.shipment_no}`, MARGIN_X, y + 9, { size: 10, bold: true });
    text(report.customer, PAGE_W / 2, y + 9, { size: 10, align: "center" });
    hLine(MARGIN_X, PAGE_W - MARGIN_X, y + 14, INK, 1.5);
    y += 22;
  }

  function columnHead() {
    text("Qty", MARGIN_X + qtyW - 6, y + 9, { bold: true, color: MUTED, align: "right" });
    text("Description", descX, y + 9, { bold: true, color: MUTED });
    text("Price", MARGIN_X + contentW - extW - 6, y + 9, { bold: true, color: MUTED, align: "right" });
    text("Extended", MARGIN_X + contentW, y + 9, { bold: true, color: MUTED, align: "right" });
    hLine(MARGIN_X, PAGE_W - MARGIN_X, y + 13, RULE, 0.6);
    y += 16;
  }

  function ensure(height: number) {
    if (y + height <= PAGE_H - MARGIN_BOTTOM) return;
    doc.addPage();
    y = MARGIN_TOP;
    pageHead();
  }

  type Body = (draw: boolean, x: number, top: number, w: number) => number;

  function box(title: string, body: Body) {
    const barH = 16;
    const bodyW = contentW - 12;
    const bodyH = body(false, MARGIN_X + 6, 0, bodyW);
    ensure(7 + barH + bodyH);
    y += 7;
    doc.setFillColor(BAR[0], BAR[1], BAR[2]);
    doc.rect(MARGIN_X, y, contentW, barH, "F");
    doc.setDrawColor(BORDER[0], BORDER[1], BORDER[2]);
    doc.setLineWidth(0.7);
    doc.roundedRect(MARGIN_X, y, contentW, barH + bodyH, 2, 2, "S");
    doc.line(MARGIN_X, y + barH, MARGIN_X + contentW, y + barH);
    text(title, MARGIN_X + 6, y + 11.3, { size: 9.5, bold: true });
    body(true, MARGIN_X + 6, y + barH, bodyW);
    y += barH + bodyH;
  }

  text(report.company, PAGE_W / 2, y + 14, { size: 16, bold: true, align: "center" });
  y += 22;
  const dateValue = invoiceDate(report.date_shipped);
  text(dateValue, PAGE_W - MARGIN_X, y + 8, { size: 8, align: "right" });
  text("Date shipped", PAGE_W - MARGIN_X - width(dateValue, 8) - 4, y + 8, {
    size: 8,
    color: MUTED,
    align: "right",
  });
  y += 14;
  pageHead();

  const labelW = 92;
  const details: Body = (draw, x, top, w) => {
    const gap = 16;
    const half = (w - gap) / 2;
    const left: [string, string][] = [
      ["Customer", report.customer],
      ["Terms", report.terms ?? ""],
      ["Shipping method", report.shipping_method ?? ""],
      ["Orders", ordersText(report)],
    ];
    const right: [string, string][] = [["Shipment No", String(report.shipment_no)]];
    if (report.sage_invoice_no) right.push(["Sage invoice", report.sage_invoice_no]);
    function column(cx: number, fields: [string, string][], colW: number) {
      let cy = top + 4;
      for (const [label, raw] of fields) {
        const lines = wrap(raw || "-", colW - labelW, 8);
        if (draw) {
          text(label, cx, cy + 8, { color: MUTED });
          lines.forEach((line, i) => text(line, cx + labelW, cy + 8 + i * 10));
        }
        cy += lines.length * 10 + 1.5;
      }
      return cy;
    }
    let yy = Math.max(column(x, left, half), column(x + half + gap, right, half)) + 4;
    if (draw) hLine(x, x + w, yy, RULE, 0.5);
    yy += 6;
    const blocks: [string, string[]][] = [
      ["SHIP TO", report.ship_to],
      ["BILL TO", report.bill_to],
    ];
    const wrapped = blocks.map(([, lines]) =>
      (lines.length ? lines : ["No address"]).flatMap((line) => wrap(line, half, 8)),
    );
    if (draw) {
      blocks.forEach(([title], i) => {
        const bx = x + i * (half + gap);
        text(title, bx, yy + 7, { size: 6.5, bold: true, color: MUTED });
        text(report.customer, bx, yy + 17, { bold: true });
        wrapped[i].forEach((line, j) =>
          text(line, bx, yy + 27 + j * 10, { color: blocks[i][1].length ? INK : MUTED }),
        );
      });
    }
    yy += 19 + Math.max(...wrapped.map((lines) => lines.length)) * 10;
    return yy + 6 - top;
  };
  box("Shipment", details);

  function drawRow(row: InvoiceRow) {
    const lines = wrap(invoiceDescription(row), descW - 8, 8);
    const height = Math.max(14, lines.length * 10 + 4);
    ensure(height);
    text(String(row.qty), MARGIN_X + qtyW - 6, y + 10, { align: "right" });
    lines.forEach((line, i) => text(line, descX, y + 10 + i * 10));
    text(usd.format(row.price), MARGIN_X + contentW - extW - 6, y + 10, { align: "right" });
    text(usd.format(row.extended), MARGIN_X + contentW, y + 10, { bold: true, align: "right" });
    hLine(MARGIN_X, PAGE_W - MARGIN_X, y + height - 1, RULE, 0.4);
    y += height;
  }

  y += 10;
  ensure(30);
  columnHead();
  const chargeAt = report.rows.findIndex((row) => row.type !== PRODUCT_TYPE.merchandise);
  if (report.rows.length === 0) {
    ensure(16);
    text("Nothing on this shipment.", MARGIN_X, y + 10, { color: MUTED });
    y += 16;
  } else {
    report.rows.forEach((row, index) => {
      if (chargeAt > 0 && index === chargeAt) {
        ensure(16);
        text("Charges", MARGIN_X, y + 11, { size: 8, bold: true, color: MUTED });
        y += 16;
      }
      drawRow(row);
    });
  }

  const { summary } = report;
  type SummaryRow = { qty?: string; label: string; amount: string; bold?: boolean; big?: boolean; ruleBelow?: boolean };
  const totals: SummaryRow[] = [
    ...summary.items.map((item) => ({
      qty: String(item.units),
      label: item.item,
      amount: usd.format(item.amount),
      ruleBelow: true,
    })),
    {
      qty: String(summary.units),
      label: "Total quantity",
      amount: usd.format(summary.merchandise),
      bold: true,
      ruleBelow: true,
    },
    { label: "Surcharges", amount: usd.format(summary.surcharge), ruleBelow: true },
    { label: "Freight", amount: usd.format(summary.freight), ruleBelow: true },
    { label: "Grand total", amount: usd.format(summary.total), bold: true, big: true },
  ];
  const summaryBody: Body = (draw, x, top, w) => {
    const tableW = w * 0.6;
    const x0 = x + w - tableW;
    let yy = top + 4;
    for (const row of totals) {
      const h = row.big ? 17 : 12;
      const size = row.big ? 10 : 8;
      const base = yy + (row.big ? 12.5 : 9);
      if (draw) {
        if (row.qty) text(row.qty, x0 + 30, base, { size, bold: row.bold, align: "right" });
        text(row.label, x0 + 38, base, { size, bold: row.bold });
        text(row.amount, x0 + tableW, base, { size, bold: row.bold, align: "right" });
        if (row.ruleBelow) hLine(x0, x0 + tableW, yy + h, RULE, 0.5);
      }
      yy += h;
    }
    return yy + 5 - top;
  };
  box("Summary", summaryBody);

  const pages = doc.getNumberOfPages();
  for (let page = 1; page <= pages; page += 1) {
    doc.setPage(page);
    text(`Page ${page} of ${pages}`, PAGE_W - MARGIN_X, PAGE_H - 26, { size: 9, align: "right" });
  }

  doc.save(`${fileName}.pdf`);
}
