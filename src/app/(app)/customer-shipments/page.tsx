import { CustomerShipmentsScreen } from "./CustomerShipmentsScreen";

export default async function CustomerShipmentsPage({
  searchParams,
}: {
  /** From the pick list: the shipment to select. */
  searchParams: Promise<{ shipment?: string }>;
}) {
  const { shipment: focusShipmentId } = await searchParams;
  return <CustomerShipmentsScreen focusShipmentId={focusShipmentId} />;
}
