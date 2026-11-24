export const cardVehicleClasses = ["Cars", "Jeep", "Bus"] as const;
export const cardDestinations = ["Oyo", "Olorunda", "Target", "Jimba"] as const;
export const cardsPerBatch = 250;
export const cardsPerProductionBatch = 5000;
export const defaultBatchColor = "#3475a3";
export const defaultCheckpointColors: Record<string, { card: string; text: string }> = {
  Oyo: { card: "#bd7b32", text: "#15314c" },
  Olorunda: { card: "#3475a3", text: "#15314c" },
  Target: { card: "#31896e", text: "#15314c" },
  Jimba: { card: "#ae6840", text: "#15314c" },
};
export const cardSizeOptions = [
  { id: "standard", label: "Standard ID card · 85.6 × 54 mm", width: 85.6, height: 54 },
  { id: "compact", label: "Compact · 80 × 50 mm", width: 80, height: 50 },
  { id: "large", label: "Large · 90 × 55 mm", width: 90, height: 55 },
] as const;
export type CardSizeId = (typeof cardSizeOptions)[number]["id"];

export type CardVehicleClass = string;
export type CardDestination = string;
export type TransportCardBatch = {
  id: number;
  vehicle_class: CardVehicleClass;
  destination: CardDestination;
  allocated_quantity: number;
  assigned_quantity?: number;
  fare_ngn: number | string | null;
};

export type TransportCardCategory = TransportCardBatch & {
  production_batch_id: number;
  legacy_batch_id: number | null;
  has_image?: boolean | number;
  checkpoint_card_color?: string;
  checkpoint_text_color?: string;
  checkpoint_border_color?: string;
};

export type TransportProductionBatch = {
  id: number;
  batch_date: string;
  created_at: string | Date;
  range_start: number;
  allocated_quantity: number;
  assigned_quantity: number;
  batch_name: string;
  accent_color: string;
  card_size: CardSizeId;
  card_width_mm: number;
  card_height_mm: number;
  categories: TransportCardCategory[];
};

export function productionBatchRangeStart(batchId: number) {
  return (batchId - 1) * cardsPerProductionBatch + 1;
}

export function cardBatchKey(vehicleClass: CardVehicleClass, destination: CardDestination) {
  return `${vehicleClass.toLowerCase()}-${destination.toLowerCase()}`;
}

