import type { PackingLine, ShipmentPackingReport } from "@/lib/customer-shipment-packing";
import { formatPercent } from "@/lib/order-summary";
import { shipmentStatusLabel } from "@/lib/customer-shipment";
import { PRODUCT_TYPE, productTypeLabel } from "@/lib/product-type";
import { isNoDropAxis } from "@/lib/size-code";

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
const AMBER: Rgb = [180, 83, 9];

const usd = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });

function today() {
  const now = new Date();
  const mm = String(now.getMonth() + 1).padStart(2, "0");
  const dd = String(now.getDate()).padStart(2, "0");
  return `${mm}/${dd}/${now.getFullYear()}`;
}

function orderLabel(orderNo: number | null) {
  return orderNo == null ? "No order" : `Order No ${orderNo}`;
}

function ordersText(report: ShipmentPackingReport) {
  if (!report.orders.length) return "-";
  return report.orders
    .map((order) => (order.po_no ? `${order.order_no} · PO ${order.po_no}` : String(order.order_no)))
    .join(", ");
}

/** Downloads the packing list as `{fileName}.pdf`. Same groups as the print page. */
export async function saveShipmentPackingPdf(report: ShipmentPackingReport, fileName: string) {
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

  function headCell(x: number, yy: number, w: number, h: number) {
    doc.setFillColor(BAR[0], BAR[1], BAR[2]);
    doc.setDrawColor(RULE[0], RULE[1], RULE[2]);
    doc.setLineWidth(0.5);
    doc.rect(x, yy, w, h, "FD");
  }

  function hLine(x1: number, x2: number, yy: number, color: Rgb, weight: number) {
    doc.setDrawColor(color[0], color[1], color[2]);
    doc.setLineWidth(weight);
    doc.line(x1, yy, x2, yy);
  }

  function pageHead() {
    text(`Packing list ${report.shipment_no}`, MARGIN_X, y + 9, { size: 10, bold: true });
    text(report.customer, PAGE_W / 2, y + 9, { size: 10, align: "center" });
    hLine(MARGIN_X, PAGE_W - MARGIN_X, y + 14, INK, 1.5);
    y += 22;
  }

  function ensure(height: number) {
    if (y + height > PAGE_H - MARGIN_BOTTOM) {
      doc.addPage();
      y = MARGIN_TOP;
      pageHead();
    }
  }

  type Body = (draw: boolean, x: number, top: number, w: number) => number;

  function box(title: string, opts: { aside?: string; right?: string; body: Body }) {
    const barH = 16;
    const gap = 7;
    const bodyW = contentW - 12;
    const bodyH = opts.body(false, MARGIN_X + 6, 0, bodyW);
    ensure(gap + barH + bodyH);
    y += gap;
    doc.setFillColor(BAR[0], BAR[1], BAR[2]);
    doc.rect(MARGIN_X, y, contentW, barH, "F");
    doc.setDrawColor(BORDER[0], BORDER[1], BORDER[2]);
    doc.setLineWidth(0.7);
    doc.roundedRect(MARGIN_X, y, contentW, barH + bodyH, 2, 2, "S");
    doc.line(MARGIN_X, y + barH, MARGIN_X + contentW, y + barH);
    text(title, MARGIN_X + 6, y + 11.3, { size: 9.5, bold: true });
    if (opts.aside) {
      text(opts.aside, MARGIN_X + 6 + width(title, 9.5, true) + 6, y + 11.3, { size: 9.5, color: MUTED });
    }
    if (opts.right) {
      text(opts.right, MARGIN_X + contentW - 6, y + 11.3, { size: 9.5, bold: true, align: "right" });
    }
    opts.body(true, MARGIN_X + 6, y + barH, bodyW);
    y += barH + bodyH;
  }

  text(report.company, PAGE_W / 2, y + 14, { size: 16, bold: true, align: "center" });
  y += 22;
  const dateValue = today();
  text(dateValue, PAGE_W - MARGIN_X, y + 8, { size: 8, align: "right" });
  text("Date", PAGE_W - MARGIN_X - width(dateValue, 8) - 3, y + 8, { size: 8, color: MUTED, align: "right" });
  y += 14;
  pageHead();

  const labelW = 86;
  const details: Body = (draw, x, top, w) => {
    const gap = 16;
    const half = (w - gap) / 2;
    const left: [string, string][] = [
      ["Customer", report.customer],
      ["Terms", report.terms ?? ""],
      ["Shipping method", report.shipping_method ?? ""],
      ["Orders", ordersText(report)],
    ];
    const right: [string, string][] = [
      ["Shipment No", String(report.shipment_no)],
      ["Status", shipmentStatusLabel(report.status)],
    ];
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
    if (report.notes) {
      yy += 4;
      if (draw) hLine(x, x + w, yy, RULE, 0.5);
      yy += 6;
      const lines = wrap(report.notes, w - 36, 8);
      if (draw) {
        text("Notes", x, yy + 8, { color: MUTED });
        lines.forEach((line, i) => text(line, x + 36, yy + 8 + i * 10));
      }
      yy += lines.length * 10;
    }
    return yy + 6 - top;
  };
  box("Shipment", { body: details });

  function merchandiseBody(line: PackingLine): Body {
    const showGrid = line.sizes.length > 0 && line.cells.length > 0;
    const pricesDiffer = line.price == null && line.cells.length > 0;
    const dropRows =
      line.hide_drop || isNoDropAxis(line.drops)
        ? [{ id: line.drops[0]?.id ?? "", code: "" }]
        : line.drops;
    const detail = [line.article, line.model, line.item].filter(Boolean).join(" · ");
    const detailText = [detail, line.fabric].filter(Boolean).join("   ");
    const cellAt = (sizeId: string, dropId: string) =>
      line.cells.find((cell) => cell.size_id === sizeId && cell.drop_id === dropId) ?? null;

    return (draw, x, top, w) => {
      let yy = top + 5;
      if (detailText) {
        const lines = wrap(detailText, w, 8);
        if (draw) lines.forEach((l, i) => text(l, x, yy + 7 + i * 9.5, { color: MUTED }));
        yy += lines.length * 9.5 + 3;
      }
      if (showGrid) {
        const dropW = line.hide_drop ? 0 : w * 0.12;
        const totalW = w * 0.1;
        const sizeW = (w - dropW - totalW) / Math.max(1, line.sizes.length);
        const fontSize = line.sizes.length > 12 ? 7 : 8;
        const headH = 13;
        if (draw) {
          let cx = x;
          if (!line.hide_drop) {
            headCell(cx, yy, dropW, headH);
            text("Drop", cx + 3, yy + 9.2, { size: fontSize, bold: true });
            cx += dropW;
          }
          for (const size of line.sizes) {
            headCell(cx, yy, sizeW, headH);
            text(size.code, cx + sizeW / 2, yy + 9.2, { size: fontSize, bold: true, align: "center" });
            cx += sizeW;
          }
          headCell(cx, yy, totalW, headH);
          text("Total", cx + totalW / 2, yy + 9.2, { size: fontSize, bold: true, align: "center" });
        }
        yy += headH;
        for (const drop of dropRows) {
          const hasNote = line.sizes.some((size) => {
            const cell = cellAt(size.id, drop.id);
            return cell && cell.qty > 0 && (cell.extra > 0 || pricesDiffer);
          });
          const rowH = hasNote ? 21 : 13;
          if (draw) {
            let cx = x;
            if (!line.hide_drop) {
              doc.setDrawColor(RULE[0], RULE[1], RULE[2]);
              doc.rect(cx, yy, dropW, rowH, "S");
              text(drop.code, cx + 3, yy + 9.2, { size: fontSize, bold: true });
              cx += dropW;
            }
            let rowSum = 0;
            for (const size of line.sizes) {
              const cell = cellAt(size.id, drop.id);
              doc.setDrawColor(RULE[0], RULE[1], RULE[2]);
              doc.rect(cx, yy, sizeW, rowH, "S");
              if (cell && cell.qty > 0) {
                rowSum += cell.qty;
                text(String(Math.round(cell.qty)), cx + sizeW / 2, yy + 9.2, {
                  size: fontSize,
                  align: "center",
                });
                const note = cell.extra > 0 ? `+${cell.extra.toFixed(2)}` : pricesDiffer ? usd.format(cell.price) : "";
                if (note) {
                  text(note, cx + sizeW / 2, yy + 17.4, { size: 6.5, color: AMBER, align: "center" });
                }
              }
              cx += sizeW;
            }
            doc.setDrawColor(RULE[0], RULE[1], RULE[2]);
            doc.rect(cx, yy, totalW, rowH, "S");
            if (rowSum > 0) {
              text(String(Math.round(rowSum)), cx + totalW / 2, yy + 9.2, {
                size: fontSize,
                bold: true,
                align: "center",
              });
            }
          }
          yy += rowH;
        }
        yy += 4;
      } else {
        if (draw) text("No qty", x, yy + 9, { size: 9, color: MUTED });
        yy += 14;
      }
      if (draw) {
        const parts: [string, string, boolean][] = [
          ["Total", String(line.ordered), false],
          ["Extended", usd.format(line.extended), true],
        ];
        let cx = x + w;
        for (let i = parts.length - 1; i >= 0; i -= 1) {
          const [label, value, bold] = parts[i];
          text(value, cx, yy + 8, { bold, align: "right" });
          cx -= width(value, 8, bold) + 3;
          text(label, cx, yy + 8, { color: MUTED, align: "right" });
          cx -= width(label, 8) + 14;
        }
      }
      yy += 12;
      return yy + 4 - top;
    };
  }

  if (report.merchandise.length === 0) {
    ensure(20);
    text("No merchandise on this shipment.", MARGIN_X, y + 14, { color: MUTED });
    y += 20;
  } else {
    for (const line of report.merchandise) {
      box(line.name, {
        aside: orderLabel(line.order_no),
        right: line.price == null ? undefined : usd.format(line.price),
        body: merchandiseBody(line),
      });
    }
  }

  if (report.charges.length > 0) {
    const charges: Body = (draw, x, top, w) => {
      const cols = {
        type: x + w * 0.28,
        order: x + w * 0.42,
        qty: x + w * 0.62,
        price: x + w * 0.78,
        ext: x + w,
      };
      let yy = top + 4;
      if (draw) {
        text("Charge", x, yy + 8, { color: MUTED, bold: true });
        text("Type", cols.type, yy + 8, { color: MUTED, bold: true });
        text("Order", cols.order, yy + 8, { color: MUTED, bold: true });
        text("Qty", cols.qty, yy + 8, { color: MUTED, bold: true, align: "right" });
        text("Price", cols.price, yy + 8, { color: MUTED, bold: true, align: "right" });
        text("Extended", cols.ext, yy + 8, { color: MUTED, bold: true, align: "right" });
      }
      yy += 12;
      for (const charge of report.charges) {
        if (draw) {
          hLine(x, x + w, yy, RULE, 0.5);
          text(charge.name, x, yy + 9);
          text(productTypeLabel(charge.type), cols.type, yy + 9);
          text(orderLabel(charge.order_no), cols.order, yy + 9);
          if (charge.type !== PRODUCT_TYPE.freight && charge.charge_rate == null) {
            text(String(charge.ordered), cols.qty, yy + 9, { align: "right" });
          }
          text(
            charge.charge_rate != null ? formatPercent(charge.charge_rate) : usd.format(charge.price ?? 0),
            cols.price,
            yy + 9,
            { align: "right" },
          );
          text(usd.format(charge.extended), cols.ext, yy + 9, { bold: true, align: "right" });
        }
        yy += 12;
      }
      return yy + 5 - top;
    };
    box("Charges", { body: charges });
  }

  const { summary } = report;
  type SummaryRow = {
    qty?: string;
    label: string;
    amount: string;
    bold?: boolean;
    big?: boolean;
    ruleBelow?: boolean;
  };
  const rows: SummaryRow[] = [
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
    for (const row of rows) {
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
  box("Summary", { body: summaryBody });

  const pages = doc.getNumberOfPages();
  for (let page = 1; page <= pages; page += 1) {
    doc.setPage(page);
    text(`Page ${page} of ${pages}`, PAGE_W - MARGIN_X, PAGE_H - 26, { size: 9, align: "right" });
  }

  doc.save(`${fileName}.pdf`);
}
