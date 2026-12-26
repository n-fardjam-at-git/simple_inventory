import { ShipmentDetailScreen } from "../../customer-shipments/ShipmentDetailScreen";

export default async function AccountingShipmentDetail({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ error?: string }>;
}) {
  const { id } = await params;
  const { error } = await searchParams;
  return <ShipmentDetailScreen id={id} error={error} accounting />;
}
