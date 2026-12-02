"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ComboBox } from "@/components/ComboBox";
import { ToggleRadio } from "@/components/ToggleRadio";
import { AvailabilityPicker } from "@/components/AvailabilityPicker";
import { DockedFilterPanel, filterToggleClass } from "@/components/filter/DockedFilterPanel";
import { FilterClear } from "@/components/filter/FilterClear";
import { PageTitle } from "@/components/ui";
import { Busy } from "@/components/WorkingBeside";
import { DismissNote } from "@/components/DismissNote";
import { FitList, FitPage } from "@/components/list/FitList";
import { SelectableRow } from "@/components/list/ListTable";
import { ProductThumb, type ProductPhoto } from "@/components/ProductThumb";
import { SysAddToCart, SysCart } from "@/components/icons/SysImages";
import { addCartToRequest, createRequestFromCart, type RequestHeaderInput } from "../my-orders/actions";
import { sortSeasonsDesc, type SeasonRow } from "@/lib/season";
import type { RequestAddress } from "../my-orders/types";
import { PostOrderPopup } from "./PostOrderPopup";
import { AvailableSizesPopup } from "./AvailableSizesPopup";
import { ShopQtyPopup } from "./ShopQtyPopup";
import { LINE_PRICE_NOTICE } from "@/lib/customer-order";
import { isSpecialPriceStage, PRICE_STAGE, priceStageLabel } from "@/lib/product-type";
import { cartKey, readCart, type CartLine } from "./cart";

export type ShopProduct = {
  id: string;
  name: string;
  price: number;
  /** Catalog price stage. Line is 1. */
  priceStage: number;
  collectionId: string | null;
  collectionName: string | null;
  brandId: string | null;
  brand: string | null;
  itemId: string | null;
  item: string | null;
  modelId: string | null;
  modelName: string | null;
  lotNo: string | null;
  colorId: string | null;
  color: string | null;
  patternId: string | null;
  pattern: string | null;
  contentId: string | null;
  content: string | null;
  availability: string | null;
  images: ProductPhoto[];
};

export type DraftOrder = { id: string; request_no: number };

const usd = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });

function ShopPrice({ product, muted = false }: { product: ShopProduct; muted?: boolean }) {
  return (
    <span className={muted ? "tabular-nums text-stone-500" : "tabular-nums"}>
      {isSpecialPriceStage(product.priceStage) ? (
        <span className="mr-1 font-medium text-red-700">{priceStageLabel(product.priceStage)}</span>
      ) : null}
      {usd.format(product.price)}
    </span>
  );
}

type ShopFilters = {
  name: string;
  collectionId: string;
  brandId: string;
  itemId: string;
  modelId: string;
  lotNo: string;
  colorId: string;
  patternId: string;
  contentId: string;
  /** Promo is on. It can be on together with Close-out. */
  promo: boolean;
  /** Close-out is on. It can be on together with Promo. */
  closeOut: boolean;
  availability: string;
};

const EMPTY_FILTER: ShopFilters = {
  name: "",
  collectionId: "",
  brandId: "",
  itemId: "",
  modelId: "",
  lotNo: "",
  colorId: "",
  patternId: "",
  contentId: "",
  promo: false,
  closeOut: false,
  availability: "",
};

const field = "w-full rounded border py-1 pr-6 pl-2";

function contains(hay: string | null | undefined, needle: string) {
  const q = needle.trim().toLocaleLowerCase("en");
  if (!q) return true;
  return (hay ?? "").toLocaleLowerCase("en").includes(q);
}

function applyShopFilters(products: ShopProduct[], f: ShopFilters) {
  return products.filter((product) => {
    if (!contains(product.name, f.name)) return false;
    if (f.collectionId && product.collectionId !== f.collectionId) return false;
    if (f.brandId && product.brandId !== f.brandId) return false;
    if (f.itemId && product.itemId !== f.itemId) return false;
    if (f.modelId && product.modelId !== f.modelId) return false;
    if (!contains(product.lotNo, f.lotNo)) return false;
    if (f.colorId && product.colorId !== f.colorId) return false;
    if (f.patternId && product.patternId !== f.patternId) return false;
    if (f.contentId && product.contentId !== f.contentId) return false;
    const stages: number[] = [];
    if (f.promo) stages.push(PRICE_STAGE.promo);
    if (f.closeOut) stages.push(PRICE_STAGE.closeOut);
    if (stages.length > 0 && !stages.includes(Number(product.priceStage ?? PRICE_STAGE.line))) return false;
    if (f.availability && (product.availability ?? "") !== f.availability) return false;
    return true;
  });
}

function namedOptions(products: ShopProduct[], idOf: (p: ShopProduct) => string | null, labelOf: (p: ShopProduct) => string | null) {
  const seen = new Map<string, string>();
  for (const product of products) {
    const id = idOf(product);
    const label = labelOf(product)?.trim();
    if (!id || !label || seen.has(id)) continue;
    seen.set(id, label);
  }
  return [...seen.entries()]
    .map(([id, label]) => ({ id, label }))
    .sort((a, b) => a.label.localeCompare(b.label, "en", { sensitivity: "base" }));
}

function isId(value: string) {
  return /^[0-9a-f-]{36}$/i.test(value);
}

export function ShopWorkspace({
  customerId,
  products,
  drafts,
  seasons,
  addresses,
}: {
  customerId: string;
  products: ShopProduct[];
  drafts: DraftOrder[];
  seasons: SeasonRow[];
  addresses: RequestAddress[];
}) {
  const router = useRouter();
  const [cart, setCart] = useState<CartLine[]>([]);
  const [ready, setReady] = useState(false);
  const [draftId, setDraftId] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const [busy, setBusy] = useState<"new" | "add" | null>(null);
  const [sizesFor, setSizesFor] = useState<ShopProduct | null>(null);
  const [qtyFor, setQtyFor] = useState<ShopProduct | null>(null);
  const [postOpen, setPostOpen] = useState(false);
  const [filterOpen, setFilterOpen] = useState(false);
  const [draft, setDraft] = useState<ShopFilters>(EMPTY_FILTER);
  const [applied, setApplied] = useState<ShopFilters>(EMPTY_FILTER);
  const [comboKey, setComboKey] = useState(0);
  const [focusId, setFocusId] = useState<string | null>(null);
  const [focusNonce, setFocusNonce] = useState(0);

  const filtered = useMemo(() => applyShopFilters(products, applied), [products, applied]);
  const isFiltered = Object.values(applied).some((value) =>
    typeof value === "boolean" ? value : value.trim() !== "",
  );
  const nameEntered = Boolean(draft.name.trim());
  const orderedSeasons = sortSeasonsDesc(seasons);
  const nameOptions = useMemo(() => {
    const seen = new Set<string>();
    const out: { id: string; label: string }[] = [];
    for (const product of products) {
      const key = product.name.toLocaleLowerCase("en");
      if (!product.name || seen.has(key)) continue;
      seen.add(key);
      out.push({ id: product.name, label: product.name });
    }
    return out;
  }, [products]);
  const lotOptions = useMemo(() => {
    const seen = new Set<string>();
    for (const product of products) {
      const lot = product.lotNo?.trim();
      if (lot) seen.add(lot);
    }
    return [...seen]
      .sort((a, b) => a.localeCompare(b, "en", { numeric: true, sensitivity: "base" }))
      .map((lot) => ({ id: lot, label: lot }));
  }, [products]);
  const modelOptions = namedOptions(
    draft.itemId ? products.filter((product) => product.itemId === draft.itemId) : products,
    (product) => product.modelId,
    (product) => product.modelName,
  );

  function resetFilter() {
    setDraft(EMPTY_FILTER);
    setApplied(EMPTY_FILTER);
    setComboKey((n) => n + 1);
  }

  function findByName() {
    const t = draft.name.trim().toLocaleLowerCase("en");
    if (!t) return;
    const row = filtered.find((product) => product.name.toLocaleLowerCase("en") === t);
    if (!row) return;
    setFocusId(row.id);
    setFocusNonce((n) => n + 1);
    setFilterOpen(false);
  }

  useEffect(() => {
    setCart(
      readCart(
        window.localStorage.getItem(cartKey(customerId)),
        new Set(products.map((product) => product.id)),
      ),
    );
    setReady(true);
  }, [customerId, products]);

  useEffect(() => {
    if (!ready) return;
    window.localStorage.setItem(cartKey(customerId), JSON.stringify(cart));
  }, [ready, customerId, cart]);

  const inCart = new Set(cart.map((line) => line.productId));
  const chosen = cart
    .map((line) => products.find((product) => product.id === line.productId))
    .filter((product): product is ShopProduct => Boolean(product));

  function finish(result: string) {
    if (!isId(result)) {
      setErr(result);
      return;
    }
    setCart([]);
    router.push(`/my-orders?open=${result}`);
    router.refresh();
  }

  async function postOrder(header: RequestHeaderInput) {
    if (busy) return "Wait for the current order to finish.";
    setBusy("new");
    try {
      const result = await createRequestFromCart(cart, header);
      if (!isId(result)) return result;
      setPostOpen(false);
      finish(result);
      return null;
    } finally {
      setBusy(null);
    }
  }

  function addToOrder() {
    const targetId = drafts.length === 1 ? drafts[0].id : draftId;
    if (busy || !targetId) return;
    setBusy("add");
    start(async () => {
      try {
        finish(await addCartToRequest(targetId, cart));
      } finally {
        setBusy(null);
      }
    });
  }

  return (
    <FitPage>
      <PageTitle
        className="mb-0"
        title="Shop"
        actions={
          products.length ? (
            <button
              type="button"
              className={filterToggleClass(isFiltered)}
              onClick={() => setFilterOpen(true)}
            >
              {isFiltered ? "Filtered" : "Filter"}
            </button>
          ) : null
        }
      />
      <p className="text-sm font-light leading-tight text-red-700">{LINE_PRICE_NOTICE}</p>
      <DockedFilterPanel
        open={filterOpen}
        onClose={() => setFilterOpen(false)}
        onApply={() => setApplied(draft)}
        onReset={resetFilter}
        comboKey={comboKey}
      >
        <div className="flex gap-2">
          <label className="min-w-0 flex-1">
            <span className="mb-1 block text-stone-500">Style No</span>
            <FilterClear
              goVisible={nameEntered}
              onGo={findByName}
              onClear={() => setDraft((d) => ({ ...d, name: "" }))}
            >
              <ComboBox
                allowEmpty
                allowAny
                className={`w-full rounded border py-1 pl-2 ${nameEntered ? "pr-10" : "pr-6"}`}
                value={draft.name}
                onChange={(id) => setDraft((d) => ({ ...d, name: id }))}
                options={nameOptions}
              />
            </FilterClear>
          </label>
          <label className="min-w-0 flex-1">
            <span className="mb-1 block text-stone-500">Collection</span>
            <FilterClear onClear={() => setDraft((d) => ({ ...d, collectionId: "" }))}>
              <ComboBox
                allowEmpty
                className={field}
                value={draft.collectionId}
                onChange={(id) => setDraft((d) => ({ ...d, collectionId: id }))}
                options={namedOptions(products, (p) => p.collectionId, (p) => p.collectionName)}
              />
            </FilterClear>
          </label>
          <label className="min-w-0 flex-1">
            <span className="mb-1 block text-stone-500">Brand</span>
            <FilterClear onClear={() => setDraft((d) => ({ ...d, brandId: "" }))}>
              <ComboBox
                allowEmpty
                className={field}
                value={draft.brandId}
                onChange={(id) => setDraft((d) => ({ ...d, brandId: id }))}
                options={namedOptions(products, (p) => p.brandId, (p) => p.brand)}
              />
            </FilterClear>
          </label>
        </div>
        <div className="flex gap-2">
          <label className="min-w-0 flex-1">
            <span className="mb-1 block text-stone-500">Lot #</span>
            <FilterClear onClear={() => setDraft((d) => ({ ...d, lotNo: "" }))}>
              <ComboBox
                allowEmpty
                allowAny
                placeholder="Lot #"
                className={field}
                value={draft.lotNo}
                onChange={(id) => setDraft((d) => ({ ...d, lotNo: id }))}
                options={lotOptions}
              />
            </FilterClear>
          </label>
          <label className="min-w-0 flex-1">
            <span className="mb-1 block text-stone-500">Item</span>
            <FilterClear onClear={() => setDraft((d) => ({ ...d, itemId: "" }))}>
              <ComboBox
                allowEmpty
                className={field}
                value={draft.itemId}
                onChange={(id) =>
                  setDraft((d) => {
                    const model = products.find((product) => product.modelId === d.modelId);
                    const modelId = id && model && model.itemId !== id ? "" : d.modelId;
                    return { ...d, itemId: id, modelId };
                  })
                }
                options={namedOptions(products, (p) => p.itemId, (p) => p.item)}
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
                options={modelOptions}
              />
            </FilterClear>
          </label>
        </div>
        <div className="flex gap-2">
          <label className="min-w-0 flex-1">
            <span className="mb-1 block text-stone-500">Color</span>
            <FilterClear onClear={() => setDraft((d) => ({ ...d, colorId: "" }))}>
              <ComboBox
                allowEmpty
                className={field}
                value={draft.colorId}
                onChange={(id) => setDraft((d) => ({ ...d, colorId: id }))}
                options={namedOptions(products, (p) => p.colorId, (p) => p.color)}
              />
            </FilterClear>
          </label>
          <label className="min-w-0 flex-1">
            <span className="mb-1 block text-stone-500">Pattern</span>
            <FilterClear onClear={() => setDraft((d) => ({ ...d, patternId: "" }))}>
              <ComboBox
                allowEmpty
                className={field}
                value={draft.patternId}
                onChange={(id) => setDraft((d) => ({ ...d, patternId: id }))}
                options={namedOptions(products, (p) => p.patternId, (p) => p.pattern)}
              />
            </FilterClear>
          </label>
          <label className="min-w-0 flex-1">
            <span className="mb-1 block text-stone-500">Content</span>
            <FilterClear onClear={() => setDraft((d) => ({ ...d, contentId: "" }))}>
              <ComboBox
                allowEmpty
                className={field}
                value={draft.contentId}
                onChange={(id) => setDraft((d) => ({ ...d, contentId: id }))}
                options={namedOptions(products, (p) => p.contentId, (p) => p.content)}
              />
            </FilterClear>
          </label>
        </div>
        <div className="relative z-20">
          <span className="mb-1 block text-stone-500">Price stage</span>
          <div className="flex flex-wrap gap-3 py-1 text-sm">
            <ToggleRadio
              label={priceStageLabel(PRICE_STAGE.promo)}
              className="text-red-700"
              checked={draft.promo}
              onToggle={() => setDraft((d) => ({ ...d, promo: !d.promo }))}
            />
            <ToggleRadio
              label={priceStageLabel(PRICE_STAGE.closeOut)}
              className="text-red-700"
              checked={draft.closeOut}
              onToggle={() => setDraft((d) => ({ ...d, closeOut: !d.closeOut }))}
            />
          </div>
        </div>
        <div className="relative z-0">
          <span className="mb-1 block text-stone-500">Availability</span>
          <FilterClear onClear={() => setDraft((d) => ({ ...d, availability: "" }))}>
            <AvailabilityPicker
              formFields={false}
              seasons={orderedSeasons}
              value={draft.availability || null}
              onChange={(next) => setDraft((d) => ({ ...d, availability: next ?? "" }))}
            />
          </FilterClear>
        </div>
      </DockedFilterPanel>
      <div className="flex min-h-0 flex-1 gap-3">
        <div className="flex min-h-0 w-2/3 min-w-0 flex-col">
          <FitList
            items={filtered}
            getKey={(product) => product.id}
            focusId={focusId}
            focusNonce={focusNonce}
            stretch
            thead={
              <thead>
                <tr className="text-stone-500">
                  <th className="py-1">Product</th>
                  <th className="py-1 whitespace-nowrap">Price</th>
                  <th className="py-1"></th>
                </tr>
              </thead>
            }
            renderRow={(product) => {
              const added = inCart.has(product.id);
              const detail = [product.brand, product.item, product.pattern, product.color, product.content]
                .filter(Boolean)
                .join(" · ");
              return (
                <SelectableRow id={product.id}>
                  <td className="py-1.5">
                    <div className="flex items-start gap-2">
                      <ProductThumb title={product.name} images={product.images} reserve />
                      <div className="min-w-0">
                        <p className="font-medium">{product.name}</p>
                        {detail ? (
                          <p className="text-xs font-light leading-tight text-stone-500">{detail}</p>
                        ) : null}
                        {product.availability ? (
                          <p className="text-xs font-light leading-tight text-red-700">{product.availability}</p>
                        ) : null}
                      </div>
                    </div>
                  </td>
                  <td className="whitespace-nowrap">
                    <ShopPrice product={product} />
                  </td>
                  <td className="py-1 whitespace-nowrap">
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        className="rounded border border-stone-300 bg-white px-2 py-1 text-xs font-medium text-stone-700 hover:bg-stone-50"
                        onClick={(event) => {
                          event.stopPropagation();
                          setSizesFor(product);
                        }}
                      >
                        Available sizes
                      </button>
                      <button
                        type="button"
                        className={`inline-flex cursor-pointer ${added ? "opacity-40" : ""}`}
                        aria-label={added ? "Change sizes" : "Add to cart"}
                        title={added ? "Change sizes" : "Add to cart"}
                        onClick={(event) => {
                          event.stopPropagation();
                          setQtyFor(product);
                        }}
                      >
                        <SysAddToCart />
                      </button>
                    </div>
                  </td>
                </SelectableRow>
              );
            }}
          />
        </div>
        <div className="flex min-h-0 w-1/3 min-w-0 flex-col overflow-hidden rounded-lg border border-stone-300 bg-[#f8f5e8] p-3">
          <div className="relative flex h-12 shrink-0 items-center overflow-hidden rounded-lg border border-[#FDE68A]/60 bg-[linear-gradient(135deg,#F59E0B,#D97706)] pr-3 pl-1 shadow-[0_1px_2px_rgba(217,119,6,0.28)]">
            <span className="pointer-events-none absolute inset-x-0 top-0 h-1/2 bg-gradient-to-b from-white/30 to-transparent" />
            <h2 className="sr-only">Cart</h2>
            <SysCart bare className="relative" />
            {chosen.length ? (
              <span className="relative ml-auto inline-flex min-w-5 items-center justify-center rounded-full bg-white/25 px-1.5 text-xs font-medium text-white tabular-nums ring-1 ring-white/40">
                {chosen.length}
              </span>
            ) : null}
          </div>
          <div className="min-h-0 flex-1 overflow-auto py-3">
            {err ? (
              <DismissNote className="mb-2 text-xs text-red-700" onDismiss={() => setErr(null)}>
                {err}
              </DismissNote>
            ) : null}
            {chosen.length ? (
              <ul className="divide-y divide-stone-200 overflow-hidden rounded-lg border border-stone-200">
                {chosen.map((product) => (
                  <li key={product.id} className="flex items-center gap-2 bg-white px-2 py-1.5 text-sm">
                    <span className="min-w-0 flex-1 truncate">{product.name}</span>
                    <ShopPrice product={product} muted />
                    <button
                      type="button"
                      className="rounded border border-stone-300 bg-white px-2 py-0.5 text-xs font-medium text-stone-700 hover:bg-stone-50"
                      onClick={() => setQtyFor(product)}
                    >
                      Sizes
                    </button>
                    <button
                      type="button"
                      className="px-1 text-base leading-none text-stone-500 hover:text-stone-800"
                      aria-label={`Remove ${product.name}`}
                      onClick={() =>
                        setCart((current) => current.filter((line) => line.productId !== product.id))
                      }
                    >
                      ×
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-stone-500">The cart is empty.</p>
            )}
          </div>
          <div className="flex shrink-0 flex-wrap items-center gap-2 border-t border-stone-200 pt-3">
            <button
              type="button"
              disabled={!chosen.length || pending || busy === "new"}
              onClick={() => setPostOpen(true)}
              className="relative h-11 overflow-hidden rounded-lg border border-[#FDE68A]/60 bg-[linear-gradient(135deg,#F59E0B,#D97706)] px-4 text-sm font-semibold text-white shadow-[0_1px_2px_rgba(217,119,6,0.28)] disabled:opacity-40"
            >
              <span className="pointer-events-none absolute inset-x-0 top-0 h-1/2 bg-gradient-to-b from-white/30 to-transparent" />
              <span className="relative">Post order</span>
            </button>
            {drafts.length ? (
              <>
                {drafts.length > 1 ? (
                  <select
                    className="h-11 rounded-lg border border-stone-300 bg-white px-2 text-sm"
                    value={draftId}
                    aria-label="Open order"
                    onChange={(event) => setDraftId(event.target.value)}
                  >
                    <option value="">Order</option>
                    {drafts.map((draft) => (
                      <option key={draft.id} value={draft.id}>
                        Order {draft.request_no}
                      </option>
                    ))}
                  </select>
                ) : null}
                <Busy on={busy === "add"} side="right">
                  <button
                    type="button"
                    disabled={!chosen.length || pending || busy === "add" || (drafts.length > 1 && !draftId)}
                    onClick={addToOrder}
                    className="relative h-11 overflow-hidden rounded-lg border border-[#FDE68A]/60 bg-[linear-gradient(135deg,#F59E0B,#D97706)] px-4 text-sm font-semibold text-white shadow-[0_1px_2px_rgba(217,119,6,0.28)] disabled:opacity-40"
                  >
                    <span className="pointer-events-none absolute inset-x-0 top-0 h-1/2 bg-gradient-to-b from-white/30 to-transparent" />
                    <span className="relative">Add to open order</span>
                  </button>
                </Busy>
              </>
            ) : null}
            <button
              type="button"
              disabled={!chosen.length}
              onClick={() => {
                window.localStorage.setItem(cartKey(customerId), JSON.stringify(cart));
                window.open("/shop/preview", "_blank", "noopener");
              }}
              className="h-11 rounded-lg border border-stone-300 bg-white px-4 text-sm font-medium text-stone-800 disabled:opacity-40"
            >
              Preview order
            </button>
          </div>
        </div>
      </div>
      {sizesFor ? (
        <AvailableSizesPopup product={sizesFor} onClose={() => setSizesFor(null)} />
      ) : null}
      {postOpen ? (
        <PostOrderPopup
          seasons={seasons}
          addresses={addresses}
          posting={busy === "new"}
          onPost={postOrder}
          onClose={() => setPostOpen(false)}
        />
      ) : null}
      {qtyFor ? (
        <ShopQtyPopup
          product={qtyFor}
          cells={cart.find((line) => line.productId === qtyFor.id)?.cells ?? []}
          onAdd={(cells) => {
            setCart((current) => {
              const index = current.findIndex((line) => line.productId === qtyFor.id);
              const line = { productId: qtyFor.id, cells };
              if (index < 0) return [...current, line];
              const next = [...current];
              next[index] = line;
              return next;
            });
            setQtyFor(null);
          }}
          onClose={() => setQtyFor(null)}
        />
      ) : null}
    </FitPage>
  );
}
