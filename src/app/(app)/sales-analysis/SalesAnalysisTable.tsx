"use client";

import { useEffect } from "react";
import { DockedPanel } from "@/components/filter/DockedPanel";
import { FitList } from "@/components/list/FitList";
import { SelectableRow, useList } from "@/components/list/ListTable";
import { formatPercentSold, formatRate, type ReorderParameters } from "@/lib/sales-analysis";
import type { SalesProduct } from "./types";

const num = "text-right tabular-nums";

/** The list as a ruled sheet. Columns that belong together share a tint (`globals.css`). */
const COLUMNS = 14;

export function SalesAnalysisTable({
  rows,
  lotStarts,
  parameters,
  focusId,
  focusNonce,
  onSelect,
}: {
  rows: SalesProduct[];
  /** The first product of each lot after the first. A blank row sits above it. */
  lotStarts: Set<string>;
  parameters: ReorderParameters;
  focusId?: string | null;
  focusNonce?: number;
  onSelect: (id: string | null) => void;
}) {
  if (rows.length === 0) return <p className="text-sm text-stone-500">No products match.</p>;
  return (
    <FitList
      items={rows}
      getKey={(row) => row.id}
      stretch
      tableClassName="sheet"
      focusId={focusId}
      focusNonce={focusNonce}
      thead={
        <thead>
          <SelectionBridge onSelect={onSelect} />
          <tr className="text-xs text-stone-700">
            <th rowSpan={2}>Product</th>
            <th colSpan={3} className="sheet-stock text-center">
              Stock
            </th>
            <th colSpan={4} className="sheet-sales text-center">
              Sales
            </th>
            <th colSpan={3} className="sheet-open text-center">
              Open orders
            </th>
            <th colSpan={3} className="sheet-reorder text-center">
              Reorder
            </th>
          </tr>
          <tr className="text-xs font-normal text-stone-600">
            <th className="sheet-stock">Arrived</th>
            <th className="sheet-stock text-right">Qty then</th>
            <th className="sheet-stock text-right">Qty now</th>
            <th className="sheet-sales text-right">Sold</th>
            <th className="sheet-sales text-right">% sold</th>
            <th className="sheet-sales text-right">Over days</th>
            <th className="sheet-sales text-right">Per week</th>
            <th className="sheet-open text-right" title="Still to come on submitted, open cuttings">
              In cutting
            </th>
            <th className="sheet-open" title="The soonest cutting. Red arrives too late to count.">
              Arrives
            </th>
            <th className="sheet-open text-right" title="Left to ship on open customer orders">
              On order
            </th>
            <th
              className="sheet-reorder text-right"
              title={`Days until stock falls to ${parameters.bufferDays} days of sales`}
            >
              Coverage
            </th>
            <th
              className="sheet-reorder"
              title={`The coverage day, less ${parameters.leadDays} days to make the goods`}
            >
              Date to reorder
            </th>
            <th className="sheet-reorder text-right" title={`${parameters.buyDays} days of sales`}>
              Open to buy
            </th>
          </tr>
        </thead>
      }
      renderRow={(row) => <ProductRow row={row} groupStart={lotStarts.has(row.id)} />}
    />
  );
}

function SelectionBridge({ onSelect }: { onSelect: (id: string | null) => void }) {
  const { selectedId } = useList();
  useEffect(() => {
    onSelect(selectedId);
  }, [onSelect, selectedId]);
  return null;
}

function ProductRow({ row, groupStart }: { row: SalesProduct; groupStart: boolean }) {
  return (
    <>
      {groupStart ? (
        <tr className="sheet-lot-gap" aria-hidden>
          <td colSpan={COLUMNS} />
        </tr>
      ) : null}
      <SelectableRow id={row.id}>
      <td className="max-w-56 truncate" title={row.name}>
        {row.name}
      </td>
      <td className="sheet-stock tabular-nums">{row.last_arrived}</td>
      <td className={`sheet-stock ${num}`}>{row.stock_level}</td>
      <td className={`sheet-stock ${num}`}>{row.on_hand}</td>
      <td className={`sheet-sales ${num}`}>{row.gone}</td>
      <td className={`sheet-sales ${num}`}>{formatPercentSold(row.gone, row.stock_level)}</td>
      <td className={`sheet-sales ${num}`}>{row.days}</td>
      <td className={`sheet-sales ${num}`}>{formatRate(row.per_week)}</td>
      <td className={`sheet-open ${num}`}>{row.in_cutting || "—"}</td>
      <td className={`sheet-open tabular-nums ${row.arrives_late ? "text-red-700" : ""}`}>
        {row.arrives ?? "—"}
      </td>
      <td className={`sheet-open ${num}`}>{row.on_order || "—"}</td>
      <td className={`sheet-reorder ${num}`}>
        {row.coverage == null ? "—" : Math.max(0, row.coverage)}
      </td>
      <td className="sheet-reorder tabular-nums">
        {row.reorder_on == null ? (
          "—"
        ) : row.reorder_due ? (
          <span className="font-medium text-red-700" title={`Was due ${row.reorder_on}`}>
            Now
          </span>
        ) : (
          row.reorder_on
        )}
      </td>
      <td className={`sheet-reorder ${num}`}>{row.open_to_buy ?? "—"}</td>
    </SelectableRow>
    </>
  );
}

/** Right dock for the selected product: the open period, earlier periods, and coming cuttings. */
export function SalesPeriodsPanel({
  product,
  open,
  onClose,
}: {
  product: SalesProduct | null;
  open: boolean;
  onClose: () => void;
}) {
  return (
    <DockedPanel
      open={open && product != null}
      onClose={onClose}
      title={product?.name ?? "Product"}
      subtitle={product?.brand || undefined}
      side="right"
      width="40rem"
    >
      {product ? (
        <div className="min-h-0 flex-1 space-y-2 overflow-auto">
          <PeriodGroup title="Since last arrival">
            <PeriodLine
              arrived={product.last_arrived}
              next="Today"
              stock={product.stock_level}
              before={product.on_hand}
              beforeLabel="Qty now"
              gone={product.gone}
              days={product.days}
              perWeek={product.per_week}
            />
          </PeriodGroup>
          <PeriodGroup title="Earlier periods">
            {product.periods.length === 0 ? (
              <p className="px-3 py-2 text-[13px] text-stone-500">No earlier period.</p>
            ) : (
              product.periods.map((period) => (
                <PeriodLine
                  key={period.id}
                  arrived={period.arrived_on}
                  next={period.next_arrived_on}
                  stock={period.stock_level}
                  before={period.on_hand_before}
                  beforeLabel="Qty before next"
                  gone={period.gone}
                  days={period.days}
                  perWeek={period.per_week}
                />
              ))
            )}
          </PeriodGroup>
          <PeriodGroup title="In cutting">
            {product.cuttings.length === 0 ? (
              <p className="px-3 py-2 text-[13px] text-stone-500">Nothing is coming.</p>
            ) : (
              product.cuttings.map((cutting) => (
                <div key={cutting.order_num} className="grid grid-cols-4 gap-x-3 px-3 py-2">
                  <Fact label="Cutting" value={String(cutting.order_num)} />
                  <Fact label="Arrives" value={cutting.arrives ?? "—"} />
                  <Fact label="Qty" value={String(cutting.qty)} />
                  <Fact
                    label="Coverage"
                    value={
                      product.coverage == null
                        ? "—"
                        : cutting.counted
                          ? "Counted"
                          : cutting.arrives
                            ? "Too late"
                            : "No date"
                    }
                    red={product.coverage != null && !cutting.counted}
                  />
                </div>
              ))
            )}
          </PeriodGroup>
        </div>
      ) : null}
    </DockedPanel>
  );
}

function PeriodGroup({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="overflow-hidden rounded-md border border-stone-300 bg-white">
      <h3 className="border-b border-stone-300 bg-stone-200 px-3 py-1 text-xs font-semibold text-stone-800">
        {title}
      </h3>
      <div className="divide-y divide-stone-200">{children}</div>
    </section>
  );
}

function Fact({ label, value, red = false }: { label: string; value: string; red?: boolean }) {
  return (
    <div className="min-w-0">
      <p className="text-[11px] leading-tight text-stone-500">{label}</p>
      <p className={`text-[13px] leading-tight tabular-nums ${red ? "text-red-700" : "text-stone-900"}`}>
        {value}
      </p>
    </div>
  );
}

function PeriodLine({
  arrived,
  next,
  stock,
  before,
  beforeLabel,
  gone,
  days,
  perWeek,
}: {
  arrived: string;
  next: string;
  stock: number;
  before: number;
  beforeLabel: string;
  gone: number;
  days: number;
  perWeek: number | null;
}) {
  return (
    <div className="grid grid-cols-4 gap-x-3 gap-y-1.5 px-3 py-2">
      <Fact label="Arrived" value={arrived} />
      <Fact label="Next" value={next} />
      <Fact label="Qty then" value={String(stock)} />
      <Fact label={beforeLabel} value={String(before)} />
      <Fact label="Sold" value={String(gone)} />
      <Fact label="% sold" value={formatPercentSold(gone, stock)} />
      <Fact label="Over days" value={String(days)} />
      <Fact label="Per week" value={formatRate(perWeek)} />
    </div>
  );
}
