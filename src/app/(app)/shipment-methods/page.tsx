import { createClient } from "@/lib/supabase/server";
import { requireRoles } from "@/lib/auth";
import { PageTitle } from "@/components/ui";
import { FitPage } from "@/components/list/FitList";
import { NewMethodForm } from "./NewMethodForm";
import { ShipmentMethodsTable, type ShipmentMethodRow } from "./ShipmentMethodsTable";

function one<T>(value: T | T[] | null | undefined): T | null {
  if (Array.isArray(value)) return value[0] ?? null;
  return value ?? null;
}

export default async function ShipmentMethodsPage() {
  await requireRoles(["admin"]);
  const supabase = await createClient();
  const [{ data: methods }, { data: priorities }] = await Promise.all([
    supabase
      .from("shipment_methods")
      .select("id, shipper, method, is_active, sort_order, priority_id, shipment_priorities ( name )")
      .order("sort_order"),
    supabase.from("shipment_priorities").select("id, name").order("sort_order"),
  ]);

  const rows: ShipmentMethodRow[] = (methods ?? []).map((row) => ({
    id: row.id,
    shipper: row.shipper,
    method: row.method,
    is_active: row.is_active,
    priority_id: row.priority_id,
    priority: one<{ name: string }>(row.shipment_priorities)?.name ?? "",
  }));
  const priorityChoices = (priorities ?? []).map((priority) => ({
    id: priority.id,
    name: priority.name,
  }));

  return (
    <div>
      <PageTitle title="Shipping methods" />
      <FitPage>
        <ShipmentMethodsTable rows={rows} priorities={priorityChoices} />
        <NewMethodForm priorities={priorityChoices} />
      </FitPage>
    </div>
  );
}
