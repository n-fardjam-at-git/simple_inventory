"use client";

import { useState } from "react";
import { RowButtons } from "@/components/list/ListTable";
import {
  AccountingEditCard,
  type CustomerShipmentRow,
  type ShipmentMethodChoice,
  type ShipmentRepChoice,
} from "./CustomerShipmentsTable";

/** Edit on the accounting shipment page. The card holds the accounting fields. */
export function AccountingDetailEdit({
  shipment,
  terms,
  methods,
  salesReps,
}: {
  shipment: CustomerShipmentRow;
  terms: string[];
  methods: ShipmentMethodChoice[];
  salesReps: ShipmentRepChoice[];
}) {
  const [editing, setEditing] = useState(false);
  if (shipment.status === "canceled") return null;
  return (
    <>
      <div className="[&>div]:flex-nowrap">
        <RowButtons
          editing={false}
          dirty={false}
          onEdit={() => setEditing(true)}
          onSave={() => {}}
          onCancel={() => {}}
        />
      </div>
      {editing ? (
        <AccountingEditCard
          shipment={shipment}
          terms={terms}
          methods={methods}
          salesReps={salesReps}
          onClose={() => setEditing(false)}
        />
      ) : null}
    </>
  );
}
