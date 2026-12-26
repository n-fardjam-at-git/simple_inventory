import type { Metadata } from "next";
import { dutyAllows, enforceDuty, requireRoles } from "@/lib/auth";
import { titleFrom, withTitle } from "@/lib/staff-name";
import { createClient } from "@/lib/supabase/server";
import { DismissNote } from "@/components/DismissNote";
import { shipmentStatusLabel } from "@/lib/customer-shipment";
import { PickingBoard } from "./PickingBoard";

export const metadata: Metadata = { title: { absolute: "Picking & shipment Board" } };

const IN_PRIORITY = new Set(["pending", "picking", "picked"]);
const STATUS_ORDER = new Map([
  ["pending", 0],
  ["picking", 1],
  ["picked", 2],
]);

type BoardRow = {
  id: string;
  shipmentNo: number;
  customer: string;
  picker: string;
  pickerId: string | null;
  status: string;
  statusKey: string;
  priority: string;
  priorityId: string | null;
  prioritySort: number | null;
};

function one<T>(raw: unknown): T | null {
  return (Array.isArray(raw) ? raw[0] : raw) as T | null;
}

export default async function PickingBoardPage() {
  const profile = await requireRoles(["admin", "warehouse", "sales_rep"]);
  enforceDuty(profile, "shipping");
  const canPick = dutyAllows(profile, "shipping", "edit");
  const supabase = await createClient();
  const [{ data: shipments, error: shipmentsError }, { data: priorities, error: prioritiesError }] =
    await Promise.all([
      supabase
        .from("customer_shipments")
        .select(
          "id, shipment_no, status, priority_id, picker_id, customers ( company_name ), shipment_priorities ( name, sort_order )",
        )
        .in("status", ["pending", "picking", "picked", "boxed_ready"])
        .order("shipment_no"),
      supabase.from("shipment_priorities").select("id, name, sort_order").order("sort_order"),
    ]);

  if (shipmentsError || prioritiesError) {
    return (
      <DismissNote className="text-sm text-red-700">
        {shipmentsError?.message ?? prioritiesError?.message}
      </DismissNote>
    );
  }

  const pickerIds = [
    ...new Set((shipments ?? []).map((shipment) => shipment.picker_id).filter((id): id is string => Boolean(id))),
  ];
  const { data: pickers, error: pickersError } = pickerIds.length
    ? await supabase.from("profiles").select("id, display_name, profile_titles ( staff_titles ( name ) )").in("id", pickerIds)
    : { data: [] as { id: string; display_name: string | null; profile_titles: unknown }[], error: null };
  if (pickersError) {
    return <DismissNote className="text-sm text-red-700">{pickersError.message}</DismissNote>;
  }
  const pickerName = new Map(
    (pickers ?? []).map((person) => [
      person.id,
      person.display_name?.trim() ? withTitle(person.display_name.trim(), titleFrom(person.profile_titles)) : "—",
    ]),
  );

  const rows: BoardRow[] = (shipments ?? []).map((shipment) => {
    const priority = one<{ name: string; sort_order: number }>(shipment.shipment_priorities);
    return {
      id: shipment.id,
      shipmentNo: shipment.shipment_no,
      customer: one<{ company_name: string }>(shipment.customers)?.company_name?.trim() || "—",
      picker: (shipment.picker_id && pickerName.get(shipment.picker_id)) || "—",
      pickerId: shipment.picker_id,
      status: shipmentStatusLabel(shipment.status),
      statusKey: shipment.status,
      priorityId: shipment.priority_id,
      priority: priority?.name?.trim() || "",
      prioritySort: priority?.sort_order ?? null,
    };
  });

  const columns = (priorities ?? []).map((priority) => ({
    id: priority.id,
    name: priority.name,
    rows: rows
      .filter((row) => IN_PRIORITY.has(row.statusKey) && row.priorityId === priority.id)
      .sort((a, b) => a.shipmentNo - b.shipmentNo),
  }));

  const boxed = rows
    .filter((row) => row.statusKey === "boxed_ready")
    .sort((a, b) => {
      const aSort = a.prioritySort ?? Number.MAX_SAFE_INTEGER;
      const bSort = b.prioritySort ?? Number.MAX_SAFE_INTEGER;
      if (aSort !== bSort) return aSort - bSort;
      return a.shipmentNo - b.shipmentNo;
    });

  const pickerList = canPick
    ? await supabase
        .from("profiles")
        .select("id, display_name, role, shipping, profile_titles ( staff_titles ( name ) )")
        .in("role", ["admin", "warehouse"])
        .order("display_name")
    : { data: [], error: null };
  if (pickerList.error) {
    return <DismissNote className="text-sm text-red-700">{pickerList.error.message}</DismissNote>;
  }

  return (
    <PickingBoard
      columns={columns}
      boxed={boxed}
      canPick={canPick}
      pickers={(pickerList.data ?? [])
        .filter((person) => person.role === "admin" || person.shipping === "view" || person.shipping === "edit")
        .map((person) => ({
          id: person.id,
          label: withTitle(person.display_name?.trim() || "Staff", titleFrom(person.profile_titles)),
        }))}
    />
  );
}
