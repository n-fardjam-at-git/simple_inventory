import { CustomerShipmentsScreen } from "../customer-shipments/CustomerShipmentsScreen";

export default async function AccountingShipmentsPage({
  searchParams,
}: {
  searchParams: Promise<{ shipment?: string }>;
}) {
  const { shipment: focusShipmentId } = await searchParams;
  return <CustomerShipmentsScreen focusShipmentId={focusShipmentId} accounting />;
}
