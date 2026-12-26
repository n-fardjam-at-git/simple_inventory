export type Role = "admin" | "warehouse" | "sales_rep" | "customer" | "vendor";

export type Duty = "dashboard" | "stock" | "sales" | "shipping" | "accounting" | "production";

export type TitleArea = Exclude<Duty, "dashboard">;

export type Access = "off" | "view" | "edit";

export const TITLE_AREAS: { id: TitleArea; label: string }[] = [
  { id: "stock", label: "Stock" },
  { id: "sales", label: "Sales" },
  { id: "shipping", label: "Shipping" },
  { id: "accounting", label: "Accounting" },
  { id: "production", label: "Production" },
];

export function titleArea(value: unknown): TitleArea | null {
  return TITLE_AREAS.some((area) => area.id === value) ? (value as TitleArea) : null;
}
