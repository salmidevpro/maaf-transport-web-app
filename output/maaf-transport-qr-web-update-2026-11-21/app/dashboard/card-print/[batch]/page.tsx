import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { TransportCardPrint } from "@/components/transport-card-print";
import { cardSizeOptions, cardsPerProductionBatch, defaultBatchColor, type TransportCardBatch } from "@/lib/card-batches";
import { queryRows } from "@/lib/db";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Print route cards", robots: { index: false, follow: false } };

export default async function PrintTransportCardBatch({ params, searchParams }: { params: Promise<{ batch: string }>; searchParams: Promise<{ trip?: string }> }) {
  const [{ batch: batchKey }, search] = await Promise.all([params, searchParams]);
  const requestedTripId = search.trip && /^-?\d+$/.test(search.trip) ? Number(search.trip) : undefined;
  const selectedTripId = requestedTripId !== undefined && requestedTripId !== 0 && Number.isSafeInteger(requestedTripId) ? requestedTripId : undefined;
  if (!/^\d+$/.test(batchKey)) notFound();
  const batchId = Number(batchKey);
  const rows = await queryRows<TransportCardBatch & { production_batch_id: number; range_start: number | string; batch_date: string; has_image: number | boolean; batch_name: string; checkpoint_card_color: string; checkpoint_text_color: string; checkpoint_border_color: string; card_size: string; custom_width_mm: number | string | null; custom_height_mm: number | string | null }>(
    `SELECT c.id, c.production_batch_id, c.vehicle_class, c.destination, c.allocated_quantity, c.fare_ngn,
       EXISTS(SELECT 1 FROM transport_production_category_images ci WHERE ci.category_id = c.id) AS has_image,
       ((b.id - 1) * ${cardsPerProductionBatch} + 1) AS range_start, b.batch_date,
       COALESCE(s.batch_name, '') AS batch_name,
       COALESCE(cc.card_color, (SELECT p.card_color FROM transport_checkpoint_color_settings p WHERE p.destination = c.destination LIMIT 1), '${defaultBatchColor}') AS checkpoint_card_color,
       COALESCE(cc.text_color, (SELECT p.text_color FROM transport_checkpoint_color_settings p WHERE p.destination = c.destination LIMIT 1), '#15314c') AS checkpoint_text_color,
       COALESCE(bc.border_color, cc.card_color, '${defaultBatchColor}') AS checkpoint_border_color,
       COALESCE(s.card_size, 'standard') AS card_size,
       (SELECT d.width_mm FROM transport_production_card_dimensions d WHERE d.production_batch_id = b.id LIMIT 1) AS custom_width_mm,
       (SELECT d.height_mm FROM transport_production_card_dimensions d WHERE d.production_batch_id = b.id LIMIT 1) AS custom_height_mm
     FROM transport_production_categories c JOIN transport_production_batches b ON b.id = c.production_batch_id
     LEFT JOIN transport_production_batch_settings s ON s.production_batch_id = b.id
     LEFT JOIN transport_production_category_color_settings cc ON cc.category_id = c.id
     LEFT JOIN transport_production_category_border_settings bc ON bc.category_id = c.id
     WHERE c.id = ? LIMIT 1`,
    [batchId],
  );
  if (!rows[0]) {
    const legacy = await queryRows<TransportCardBatch>("SELECT id, vehicle_class, destination, allocated_quantity, fare_ngn FROM transport_card_batches WHERE id = ? LIMIT 1", [batchId]);
    if (!legacy[0]) notFound();
    return <TransportCardPrint batchId={legacy[0].id} vehicleClass={legacy[0].vehicle_class} destination={legacy[0].destination} quantity={Number(legacy[0].allocated_quantity)} checkpointCardColor={defaultBatchColor} selectedTripId={selectedTripId} />;
  }
  const cardSize = cardSizeOptions.find((option) => option.id === rows[0].card_size) ?? cardSizeOptions[0];
  return <TransportCardPrint batchId={rows[0].id} productionBatchId={Number(rows[0].production_batch_id)} rangeStart={Number(rows[0].range_start)} vehicleClass={rows[0].vehicle_class} destination={rows[0].destination} quantity={Number(rows[0].allocated_quantity)} categoryImageUrl={rows[0].has_image ? `/api/admin/transport-card-batches/category-image?categoryId=${rows[0].id}` : undefined} batchName={rows[0].batch_name} checkpointCardColor={rows[0].checkpoint_card_color} checkpointTextColor={rows[0].checkpoint_text_color} checkpointBorderColor={rows[0].checkpoint_border_color} cardWidthMm={Number(rows[0].custom_width_mm ?? cardSize.width)} cardHeightMm={Number(rows[0].custom_height_mm ?? cardSize.height)} selectedTripId={selectedTripId} />;
}
