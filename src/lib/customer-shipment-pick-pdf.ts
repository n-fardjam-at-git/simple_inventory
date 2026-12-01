import type { ShipmentPickLine, ShipmentPickReport } from "@/lib/customer-shipment-pick";

type Rgb = [number, number, number];

const PAGE_W = 612;
const PAGE_H = 792;
const MARGIN_X = 36;
const MARGIN_TOP = 36;
const MARGIN_BOTTOM = 36;

const INK: Rgb = [28, 25, 23];
const MUTED: Rgb = [120, 113, 108];
const RULE: Rgb = [214, 211, 209];
const BAR: Rgb = [231, 229, 228];
const BORDER: Rgb = [168, 162, 158];

function stamp() {
  const now = new Date();
  const mm = String(now.getMonth() + 1).padStart(2, "0");
  const dd = String(now.getDate()).padStart(2, "0");
  const hour = now.getHours();
  const minute = String(now.getMinutes()).padStart(2, "0");
  return `${mm}/${dd}/${now.getFullYear()} ${hour % 12 || 12}:${minute} ${hour >= 12 ? "PM" : "AM"}`;
}

/**
 * Downloads the pick list as `{fileName}.pdf`: the cover, then the pick sheets.
 * Nothing is written to the database. The page count includes the cover.
 */
export async function saveShipmentPickPdf(
  report: ShipmentPickReport,
  fileName: string,
  processor: string,
) {
  const { jsPDF } = await import("jspdf");
  const doc = new jsPDF({ unit: "pt", format: "letter" });
  doc.setProperties({ title: fileName });
  const contentW = PAGE_W - MARGIN_X * 2;
  const printed = stamp();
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

  function pageHead() {
    text(`Shipment ${report.shipment_no}`, MARGIN_X, y + 9, { size: 10, bold: true });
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

  function address(draw: boolean, x: number, top: number, w: number, title: string, lines: string[]) {
    const wrapped = (lines.length ? lines : ["No address"]).flatMap((line) => wrap(line, w, 9));
    if (draw) {
      text(title, x, top + 8, { size: 7, bold: true, color: MUTED });
      text(report.customer, x, top + 20, { size: 10, bold: true });
      wrapped.forEach((line, i) =>
        text(line, x, top + 32 + i * 12, { size: 10, color: lines.length ? INK : MUTED }),
      );
    }
    return 28 + wrapped.length * 12;
  }

  // ---- Cover: its own sheet ------------------------------------------------
  text(`Shipment ${report.shipment_no}`, PAGE_W / 2, y + 28, { size: 22, bold: true, align: "center" });
  y += 70;
  const colGap = 28;
  const colW = (contentW - colGap) / 2;
  const shipH = address(false, MARGIN_X, y, colW, "SHIP TO", report.ship_to);
  const billH = address(false, MARGIN_X + colW + colGap, y, colW, "BILL TO", report.bill_to);
  address(true, MARGIN_X, y, colW, "SHIP TO", report.ship_to);
  address(true, MARGIN_X + colW + colGap, y, colW, "BILL TO", report.bill_to);
  y += Math.max(shipH, billH) + 28;
  text("PICKER", MARGIN_X, y, { size: 7, bold: true, color: MUTED });
  text("PROCESSOR", MARGIN_X + colW + colGap, y, { size: 7, bold: true, color: MUTED });
  text(report.picker || "—", MARGIN_X, y + 14, { size: 11, bold: true });
  text(processor || "—", MARGIN_X + colW + colGap, y + 14, { size: 11, bold: true });

  // ---- Pick sheets ---------------------------------------------------------
  doc.addPage();
  y = MARGIN_TOP;
  text(report.company, PAGE_W / 2, y + 14, { size: 16, bold: true, align: "center" });
  y += 28;
  pageHead();

  const labelW = 74;
  const details: Body = (draw, x, top, w) => {
    const gap = 16;
    const half = (w - gap) / 2;
    const left: [string, string][] = [
      ["Shipment No", String(report.shipment_no)],
      ["Customer", report.customer],
      ["Picker", report.picker || "—"],
      ["Priority", report.priority || "—"],
    ];
    const right: [string, string][] = [
      ["Printed", printed],
      ["Printed by", processor || "—"],
    ];
    function column(cx: number, fields: [string, string][]) {
      let cy = top + 4;
      for (const [label, raw] of fields) {
        const lines = wrap(raw || "—", half - labelW, 8);
        if (draw) {
          text(label, cx, cy + 8, { color: MUTED });
          lines.forEach((line, i) => text(line, cx + labelW, cy + 8 + i * 10));
        }
        cy += lines.length * 10 + 1.5;
      }
      return cy;
    }
    let yy = Math.max(column(x, left), column(x + half + gap, right)) + 4;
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
    return yy + 4 - top;
  };
  box("Shipment", { body: details });

  function productBody(line: ShipmentPickLine): Body {
    const showGrid = line.sizes.length > 0 && line.cells.some((cell) => cell.qty > 0);
    const dropRows = line.hide_drop ? [{ id: line.drops[0]?.id ?? "", code: "" }] : line.drops;
    const qtyAt = (sizeId: string, dropId: string) =>
      line.cells.find((cell) => cell.size_id === sizeId && cell.drop_id === dropId)?.qty ?? 0;
    return (draw, x, top, w) => {
      let yy = top + 4;
      if (!showGrid) {
        if (draw) text("No qty", x, yy + 9, { color: MUTED });
        return yy + 16 - top;
      }
      const dropW = line.hide_drop ? 0 : w * 0.12;
      const totalW = w * 0.1;
      const sizeW = (w - dropW - totalW) / Math.max(1, line.sizes.length);
      const fontSize = line.sizes.length > 12 ? 7 : 8;
      const headH = 13;
      const rowH = 16;
      if (draw) {
        let cx = x;
        const paintHead = (label: string, cellW: number, align: "left" | "center") => {
          doc.setFillColor(BAR[0], BAR[1], BAR[2]);
          doc.setDrawColor(RULE[0], RULE[1], RULE[2]);
          doc.setLineWidth(0.5);
          doc.rect(cx, yy, cellW, headH, "FD");
          text(label, align === "center" ? cx + cellW / 2 : cx + 3, yy + 9.2, {
            size: fontSize,
            bold: true,
            align,
          });
          cx += cellW;
        };
        if (!line.hide_drop) paintHead("Drop", dropW, "left");
        for (const size of line.sizes) paintHead(size.code, sizeW, "center");
        paintHead("Total", totalW, "center");
      }
      yy += headH;
      for (const drop of dropRows) {
        if (draw) {
          let cx = x;
          const cell = (cellW: number, value: string, mark: boolean, bold = false) => {
            doc.setDrawColor(RULE[0], RULE[1], RULE[2]);
            doc.setLineWidth(0.5);
            doc.rect(cx, yy, cellW, rowH, "S");
            if (value) {
              const markW = mark ? 9 : 0;
              text(value, cx + (cellW - markW) / 2, yy + 11, {
                size: fontSize,
                bold,
                align: "center",
              });
              if (mark) {
                doc.setDrawColor(INK[0], INK[1], INK[2]);
                doc.setLineWidth(0.6);
                doc.rect(cx + cellW / 2 + width(value, fontSize) / 2 + 2, yy + 4, 8, 8, "S");
              }
            }
            cx += cellW;
          };
          if (!line.hide_drop) cell(dropW, drop.code, false, true);
          let rowSum = 0;
          for (const size of line.sizes) {
            const qty = qtyAt(size.id, drop.id);
            rowSum += qty;
            cell(sizeW, qty > 0 ? String(Math.round(qty)) : "", qty > 0);
          }
          cell(totalW, rowSum > 0 ? String(Math.round(rowSum)) : "", false, true);
        }
        yy += rowH;
      }
      return yy + 4 - top;
    };
  }

  if (report.lines.length === 0) {
    ensure(20);
    text("No merchandise on this shipment.", MARGIN_X, y + 14, { color: MUTED });
    y += 20;
  } else {
    for (const line of report.lines) {
      const look = [line.brand, line.color, line.item === "—" ? "" : line.item].filter(Boolean).join(" ");
      box(line.name, {
        aside: line.order_no == null ? "No order" : `Order No ${line.order_no}`,
        right: line.location || "—",
        body: (draw, x, top, w) => {
          const grid = productBody(line)(draw, x, look ? top + 14 : top, w);
          if (look && draw) text(look, x, top + 10, { color: MUTED });
          return grid + (look ? 14 : 0);
        },
      });
    }
    const summary: Body = (draw, x, top, w) => {
      const tableW = 180;
      const x0 = x + w - tableW;
      const checks = ["Check correct", "Mistake"];
      if (draw) {
        checks.forEach((label, i) => {
          const cy = top + 6 + i * 18;
          doc.setDrawColor(INK[0], INK[1], INK[2]);
          doc.setLineWidth(0.8);
          doc.rect(x, cy, 11, 11, "S");
          text(label, x + 16, cy + 9, { size: 10 });
        });
      }
      let yy = top + 4;
      if (draw) {
        text("Item", x0, yy + 9, { bold: true, color: MUTED });
        text("Qty", x0 + tableW, yy + 9, { bold: true, color: MUTED, align: "right" });
      }
      yy += 14;
      for (const row of report.items) {
        if (draw) {
          text(row.item, x0, yy + 9);
          text(String(row.qty), x0 + tableW, yy + 9, { align: "right" });
          hLine(x0, x0 + tableW, yy + 12, RULE, 0.5);
        }
        yy += 14;
      }
      if (draw) {
        text("Grand total", x0, yy + 12, { size: 10, bold: true });
        text(String(report.total), x0 + tableW, yy + 12, { size: 10, bold: true, align: "right" });
      }
      return Math.max(yy + 18, top + 8 + checks.length * 18) - top;
    };
    box("Summary", { body: summary });
  }

  const pages = doc.getNumberOfPages();
  for (let page = 2; page <= pages; page += 1) {
    doc.setPage(page);
    text(`${page} of ${pages}`, PAGE_W - MARGIN_X, MARGIN_TOP + 9, { size: 9, align: "right" });
  }

  doc.save(`${fileName}.pdf`);
}
