import { createClient } from "@/lib/supabase/server";

/** Blank rows on the one-page box sheet. Twenty is what fits under the header. */
export const BOX_ROWS = 20;

function one<T>(raw: unknown): T | null {
  return (Array.isArray(raw) ? raw[0] : raw) as T | null;
}

function addressLines(shipment: Record<string, unknown>, prefix: "ship" | "bill") {
  const text = (key: string) => {
    const value = shipment[`${prefix}_${key}`];
    return typeof value === "string" ? value.trim() : "";
  };
  const cityLine = [text("city"), [text("region"), text("postal_code")].filter(Boolean).join(" ")]
    .filter(Boolean)
    .join(", ");
  return [text("address_line1"), text("address_line2"), cityLine, text("country")].filter(Boolean);
}

/** Header of the blank box sheet. The size and weight lines are empty on paper. */
export type ShipmentBoxSheet = {
  shipment_no: number;
  customer: string;
  ship_to: string[];
  bill_to: string[];
};

const ADDRESS =
  "shipment_no, customers ( company_name ), ship_address_line1, ship_address_line2, ship_city, ship_region, ship_postal_code, ship_country, bill_address_line1, bill_address_line2, bill_city, bill_region, bill_postal_code, bill_country";

/** The shipment number and the ship-to and bill-to copied onto the shipment. */
export async function loadShipmentBoxSheet(shipmentId: string): Promise<ShipmentBoxSheet | null> {
  const supabase = await createClient();
  const { data: shipment } = await supabase
    .from("customer_shipments")
    .select(ADDRESS)
    .eq("id", shipmentId)
    .maybeSingle();
  if (!shipment) return null;

  return {
    shipment_no: shipment.shipment_no,
    customer: one<{ company_name: string }>(shipment.customers)?.company_name ?? "",
    ship_to: addressLines(shipment as Record<string, unknown>, "ship"),
    bill_to: addressLines(shipment as Record<string, unknown>, "bill"),
  };
}
