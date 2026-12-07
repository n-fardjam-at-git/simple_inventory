"use client";

import { useCallback, useState } from "react";
import { ComboBox } from "@/components/ComboBox";
import { DockedFilterPanel, filterToggleClass } from "@/components/filter/DockedFilterPanel";
import { FilterClear } from "@/components/filter/FilterClear";
import { FitPage } from "@/components/list/FitList";
import { SysGear } from "@/components/icons/SysImages";
import { ToggleRadio } from "@/components/ToggleRadio";
import { PageTitle } from "@/components/ui";
import type { AnalysisParameter } from "@/lib/analysis-parameters";
import { SalesAnalysisTable, SalesPeriodsPanel } from "./SalesAnalysisTable";
import { ParametersCard } from "./ParametersCard";
import { byCatalog, byWeeklyRate, groupByLot, type ReorderParameters } from "@/lib/sales-analysis";
import { INSTOCK, type SeasonRow } from "@/lib/season";
import type { SalesProduct } from "./types";

const field = "w-full rounded border py-1 pl-2 pr-6";

type Filters = {
  name: string;
  brandId: string;
  article: string;
  colorNum: string;
  itemId: string;
  modelId: string;
  collectionId: string;
  /** Instock, a season name, or blank for every availability. */
  availability: string;
  /** "1" active, "0" inactive, blank keeps both. The list opens on "1". */
  active: string;
};

/** The list opens here. Reset returns here, with Active on. */
const BASE: Filters = {
  name: "",
  brandId: "",
  article: "",
  colorNum: "",
  itemId: "",
  modelId: "",
  collectionId: "",
  availability: "",
  active: "1",
};

function contains(hay: string, needle: string) {
  const query = needle.trim().toLocaleLowerCase("en");
  if (!query) return true;
  return hay.toLocaleLowerCase("en").includes(query);
}

function matches(row: SalesProduct, filters: Filters) {
  if (!contains(row.name, filters.name)) return false;
  if (filters.brandId && row.brand_id !== filters.brandId) return false;
  if (!contains(row.article, filters.article)) return false;
  if (!contains(row.color_num, filters.colorNum)) return false;
  if (filters.itemId && row.item_id !== filters.itemId) return false;
  if (filters.modelId && row.model_id !== filters.modelId) return false;
  if (filters.collectionId && row.collection_id !== filters.collectionId) return false;
  if (filters.availability && row.availability !== filters.availability) return false;
  if (filters.active === "1" && !row.is_active) return false;
  if (filters.active === "0" && row.is_active) return false;
  return true;
}

function narrowed(applied: Filters) {
  return (Object.entries(applied) as [keyof Filters, string][]).some(([key, value]) =>
    key === "active" ? value !== "1" : value.trim() !== "",
  );
}

function choices(rows: SalesProduct[], idOf: (row: SalesProduct) => string, labelOf: (row: SalesProduct) => string) {
  return [...new Map(rows.filter((row) => idOf(row)).map((row) => [idOf(row), labelOf(row)])).entries()]
    .map(([id, label]) => ({ id, label }))
    .sort((a, b) => a.label.localeCompare(b.label, "en", { sensitivity: "base" }));
}

export function SalesAnalysisWorkspace({
  rows,
  parameters,
  catalog,
  seasons,
}: {
  rows: SalesProduct[];
  parameters: ReorderParameters;
  catalog: AnalysisParameter[] | null;
  seasons: SeasonRow[];
}) {
  const [filterOpen, setFilterOpen] = useState(false);
  const [draft, setDraft] = useState<Filters>(BASE);
  const [applied, setApplied] = useState<Filters>(BASE);
  const [comboKey, setComboKey] = useState(0);
  const [focusId, setFocusId] = useState<string | null>(null);
  const [focusNonce, setFocusNonce] = useState(0);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [periodsOpen, setPeriodsOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [rateSort, setRateSort] = useState(false);
  const onSelect = useCallback((id: string | null) => {
    setSelectedId(id);
    if (!id) setPeriodsOpen(false);
  }, []);
  const filtered = groupByLot(rows.filter((row) => matches(row, applied)), rateSort ? byWeeklyRate : byCatalog);
  const selected = filtered.rows.find((row) => row.id === selectedId) ?? null;
  const isFiltered = narrowed(applied);
  const brands = choices(rows, (row) => row.brand_id, (row) => row.brand);
  const items = choices(rows, (row) => row.item_id, (row) => row.item);
  const models = choices(rows, (row) => row.model_id, (row) => row.model);
  const collections = choices(rows, (row) => row.collection_id, (row) => row.collection);

  function reset() {
    setDraft(BASE);
    setApplied(BASE);
    setComboKey((key) => key + 1);
  }

  function findByName() {
    const name = draft.name.trim().toLocaleLowerCase("en");
    if (!name) return;
    const row = filtered.rows.find((item) => item.name.toLocaleLowerCase("en").includes(name));
    if (!row) return;
    setFocusId(row.id);
    setFocusNonce((nonce) => nonce + 1);
    setFilterOpen(false);
  }

  return (
    <>
      <FitPage>
        <PageTitle
          title="Sales analysis"
          actions={
            <div className="flex items-center gap-2">
              <div className="flex items-center gap-2">
                <span className="text-sm text-stone-600">Sort by per week</span>
                <div className="inline-flex overflow-hidden rounded border border-stone-300 bg-white">
                  <button
                    type="button"
                    className={`px-2.5 py-1.5 text-sm leading-none ${
                      rateSort ? "bg-stone-900 text-white" : "text-stone-800 hover:bg-stone-50"
                    }`}
                    aria-label="Sort by per week, fastest first"
                    title="Fastest first"
                    onClick={() => setRateSort(true)}
                  >
                    ↓
                  </button>
                  {rateSort ? (
                    <button
                      type="button"
                      className="border-l border-stone-300 px-2.5 py-1.5 text-sm leading-none text-stone-800 hover:bg-stone-50"
                      aria-label="Default sort"
                      title="Brand, article, color, item, model"
                      onClick={() => setRateSort(false)}
                    >
                      ×
                    </button>
                  ) : null}
                </div>
              </div>
              <button
                type="button"
                className="inline-flex cursor-pointer rounded text-stone-600 hover:text-stone-900"
                aria-label="Analysis parameters"
                title="Analysis parameters"
                onClick={() => setSettingsOpen(true)}
              >
                <SysGear />
              </button>
              {selected ? (
                <button
                  type="button"
                  className={filterToggleClass(false)}
                  title="Earlier periods and coming cuttings of the selected product"
                  onClick={() => setPeriodsOpen(true)}
                >
                  Periods
                </button>
              ) : null}
              <button type="button" className={filterToggleClass(isFiltered)} onClick={() => setFilterOpen(true)}>
                {isFiltered ? "Filtered" : "Filter"}
              </button>
            </div>
          }
        />
        {rows.length === 0 ? (
          <p className="text-sm text-stone-500">No arrivals yet.</p>
        ) : (
          <SalesAnalysisTable
            rows={filtered.rows}
            lotStarts={filtered.lotStarts}
            parameters={parameters}
            focusId={focusId}
            focusNonce={focusNonce}
            onSelect={onSelect}
          />
        )}
      </FitPage>
      {settingsOpen ? <ParametersCard rows={catalog} onClose={() => setSettingsOpen(false)} /> : null}
      <SalesPeriodsPanel
        product={selected}
        open={periodsOpen}
        onClose={() => setPeriodsOpen(false)}
      />
      <DockedFilterPanel
        open={filterOpen}
        onClose={() => setFilterOpen(false)}
        onApply={() => setApplied(draft)}
        onReset={reset}
        comboKey={comboKey}
      >
        <label className="block">
          <span className="mb-1 block text-stone-500">Product</span>
          <FilterClear goVisible={Boolean(draft.name.trim())} onGo={findByName} onClear={() => setDraft((d) => ({ ...d, name: "" }))}>
            <input
              className="w-full rounded border py-1 pl-2 pr-12"
              value={draft.name}
              onChange={(event) => setDraft((d) => ({ ...d, name: event.target.value }))}
            />
          </FilterClear>
        </label>
        <label className="mt-3 block">
          <span className="mb-1 block text-stone-500">Brand</span>
          <FilterClear onClear={() => setDraft((d) => ({ ...d, brandId: "" }))}>
            <ComboBox
              allowEmpty
              className={field}
              value={draft.brandId}
              onChange={(id) => setDraft((d) => ({ ...d, brandId: id }))}
              options={brands}
            />
          </FilterClear>
        </label>
        <div className="mt-3 flex gap-2">
          <label className="min-w-0 flex-1">
            <span className="mb-1 block text-stone-500">Article</span>
            <FilterClear onClear={() => setDraft((d) => ({ ...d, article: "" }))}>
              <input
                className="w-full rounded border py-1 pl-2 pr-6"
                value={draft.article}
                onChange={(event) => setDraft((d) => ({ ...d, article: event.target.value }))}
              />
            </FilterClear>
          </label>
          <label className="min-w-0 flex-1">
            <span className="mb-1 block text-stone-500">Color number</span>
            <FilterClear onClear={() => setDraft((d) => ({ ...d, colorNum: "" }))}>
              <input
                className="w-full rounded border py-1 pl-2 pr-6"
                value={draft.colorNum}
                onChange={(event) => setDraft((d) => ({ ...d, colorNum: event.target.value }))}
              />
            </FilterClear>
          </label>
        </div>
        <div className="mt-3 flex gap-2">
          <label className="min-w-0 flex-1">
            <span className="mb-1 block text-stone-500">Item</span>
            <FilterClear onClear={() => setDraft((d) => ({ ...d, itemId: "" }))}>
              <ComboBox
                allowEmpty
                className={field}
                value={draft.itemId}
                onChange={(id) => setDraft((d) => ({ ...d, itemId: id }))}
                options={items}
              />
            </FilterClear>
          </label>
          <label className="min-w-0 flex-1">
            <span className="mb-1 block text-stone-500">Model</span>
            <FilterClear onClear={() => setDraft((d) => ({ ...d, modelId: "" }))}>
              <ComboBox
                allowEmpty
                className={field}
                value={draft.modelId}
                onChange={(id) => setDraft((d) => ({ ...d, modelId: id }))}
                options={models}
              />
            </FilterClear>
          </label>
        </div>
        <label className="mt-3 block">
          <span className="mb-1 block text-stone-500">Collection</span>
          <FilterClear onClear={() => setDraft((d) => ({ ...d, collectionId: "" }))}>
            <ComboBox
              allowEmpty
              className={field}
              value={draft.collectionId}
              onChange={(id) => setDraft((d) => ({ ...d, collectionId: id }))}
              options={collections}
            />
          </FilterClear>
        </label>
        <div className="mt-3 flex items-end gap-2">
          <label className="inline-flex shrink-0 items-center gap-1.5 pb-1.5">
            <input
              type="checkbox"
              checked={draft.availability === INSTOCK}
              onChange={(event) =>
                setDraft((d) => ({ ...d, availability: event.target.checked ? INSTOCK : "" }))
              }
            />
            Instock
          </label>
          {draft.availability === INSTOCK ? null : (
            <label className="min-w-0 flex-1">
              <span className="mb-1 block text-stone-500">Season</span>
              <FilterClear onClear={() => setDraft((d) => ({ ...d, availability: "" }))}>
                <ComboBox
                  allowEmpty
                  className={field}
                  placeholder="Season"
                  value={draft.availability}
                  onChange={(id) => setDraft((d) => ({ ...d, availability: id }))}
                  options={seasons.map((season) => ({ id: season.season, label: season.season }))}
                />
              </FilterClear>
            </label>
          )}
        </div>
        <div className="mt-3">
          <span className="mb-1 block text-stone-500">Active</span>
          <div className="flex flex-wrap gap-3 py-1 text-sm">
            <ToggleRadio
              label="Active"
              checked={draft.active === "1"}
              onToggle={() => setDraft((d) => ({ ...d, active: d.active === "1" ? "" : "1" }))}
            />
            <ToggleRadio
              label="Inactive"
              checked={draft.active === "0"}
              onToggle={() => setDraft((d) => ({ ...d, active: d.active === "0" ? "" : "0" }))}
            />
          </div>
        </div>
      </DockedFilterPanel>
    </>
  );
}
