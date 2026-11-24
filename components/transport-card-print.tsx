"use client";

import { useEffect, useMemo, useState, type CSSProperties, type FormEvent } from "react";
import Link from "next/link";
import QRCode from "qrcode";
import { ArrowLeft, BusFront, CarFront, Check, CheckCircle2, ChevronDown, CirclePlus, LoaderCircle, Package, Printer, RefreshCw, ShieldAlert, Trash2, Truck, Wifi, X } from "lucide-react";
import { type CardTrip, type CardTripItem } from "@/lib/card-trips";

type Batch = { id: number; vehicle_class: string; destination: string; allocated_quantity: number; production_batch_id?: number; range_start?: number; batch_date?: string };
type BatchResponse = { batch: Batch; trips: CardTrip[]; nextSerial: number | null; nextCode: string | null; checkpointCount: number };
type GoodsInput = { description: string };
const emptyTrips: CardTrip[] = [];

const icons: Record<string, typeof CarFront> = { Cars: CarFront, Jeep: Truck, Bus: BusFront };
const vehiclePhotos: Record<string, string> = {
  Cars: "/images/maaf-car.jpg",
  Jeep: "/images/maaf-jeep.jpg",
  Bus: "/images/maaf-bus.jpg",
};
const destinationTones: Record<string, string> = { Oyo: "oyo", Olorunda: "olorunda", Target: "target", Jimba: "jimba" };

async function responseJson<T>(response: Response): Promise<T> {
  const text = await response.text();
  let result: unknown = null;
  try { if (text) result = JSON.parse(text); }
  catch { throw new Error(`The server returned an invalid response (${response.status}).`); }
  if (!response.ok) {
    const message = result && typeof result === "object" && "error" in result && typeof result.error === "string" ? result.error : "The request could not be completed.";
    throw new Error(message);
  }
  if (result == null) throw new Error("The server returned an empty response. Refresh and try again.");
  return result as T;
}

declare global {
  interface Window {
    MaafPdfBridge?: { savePdf: (fileName: string, base64: string) => string };
  }
}

function tripIdentity(trip: CardTrip) {
  return `${trip.source ?? (trip.id < 0 ? "assignment" : "legacy")}:${trip.id}`;
}

function mixHex(color: string, target: string, amount: number) {
  const source = /^#[\da-f]{6}$/i.test(color) ? color : "#3475a3";
  const from = [1, 3, 5].map((index) => parseInt(source.slice(index, index + 2), 16));
  const to = [1, 3, 5].map((index) => parseInt(target.slice(index, index + 2), 16));
  return "#" + from.map((value, index) => Math.round(value + (to[index] - value) * amount).toString(16).padStart(2, "0")).join("");
}

type PdfDocument = import("jspdf").jsPDF;

function setPdfColor(pdf: PdfDocument, color: string, mode: "fill" | "text" | "draw") {
  const value = /^#[\da-f]{6}$/i.test(color) ? color.slice(1) : "15314c";
  const red = Number.parseInt(value.slice(0, 2), 16);
  const green = Number.parseInt(value.slice(2, 4), 16);
  const blue = Number.parseInt(value.slice(4, 6), 16);
  if (mode === "fill") pdf.setFillColor(red, green, blue);
  else if (mode === "draw") pdf.setDrawColor(red, green, blue);
  else pdf.setTextColor(red, green, blue);
}

async function imageDataUrl(url: string) {
  const response = await fetch(url);
  if (!response.ok) throw new Error("The vehicle image could not be loaded for the front sheet.");
  const blob = await response.blob();
  return await new Promise<{ data: string; format: "PNG" | "JPEG" | "WEBP" }>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => typeof reader.result === "string" ? resolve({ data: reader.result, format: blob.type.includes("png") ? "PNG" : blob.type.includes("webp") ? "WEBP" : "JPEG" }) : reject(new Error("The vehicle image could not be prepared."));
    reader.onerror = () => reject(new Error("The vehicle image could not be prepared."));
    reader.readAsDataURL(blob);
  });
}

function drawCardFront(pdf: PdfDocument, x: number, y: number, width: number, height: number, destination: string, vehicleClass: string, routeColor: string, photo?: { data: string; format: "PNG" | "JPEG" | "WEBP" }) {
  setPdfColor(pdf, routeColor, "fill");
  pdf.roundedRect(x, y, width, height, 2.5, 2.5, "F");
  if (photo) pdf.addImage(photo.data, photo.format, x, y, width, height, undefined, "FAST");
  setPdfColor(pdf, "#fff5e8", "fill");
  pdf.roundedRect(x + width * 0.06, y + height * 0.08, width * 0.88, height * 0.23, height * 0.1, height * 0.1, "F");
  pdf.setFont("helvetica", "bold");
  pdf.setFontSize(Math.max(7, Math.min(10, width * 0.115)));
  setPdfColor(pdf, "#624c38", "text");
  pdf.text("TRANSPORT", x + width * 0.24, y + height * 0.225, { align: "center" });
  setPdfColor(pdf, routeColor, "fill");
  pdf.roundedRect(x + width * 0.49, y + height * 0.11, width * 0.028, height * 0.15, 0.3, 0.3, "F");
  setPdfColor(pdf, "#15314c", "text");
  pdf.text(destination.toUpperCase(), x + width * 0.73, y + height * 0.225, { align: "center", maxWidth: width * 0.34 });
  pdf.setFontSize(Math.max(8, Math.min(11, width * 0.13)));
  setPdfColor(pdf, "#ffffff", "text");
  pdf.text(vehicleClass.toUpperCase(), x + width * 0.82, y + height * 0.83, { align: "right", maxWidth: width * 0.35 });
}

function drawCardBack(pdf: PdfDocument, trip: CardTrip, qrCode: string, x: number, y: number, width: number, height: number, destination: string, classLabel: string, checkpointCount: number, routeColor: string, textColor: string, borderColor: string) {
  setPdfColor(pdf, "#faf6ee", "fill");
  setPdfColor(pdf, borderColor, "draw");
  pdf.setLineWidth(0.35);
  pdf.roundedRect(x, y, width, height, 2.5, 2.5, "FD");

  // Pale diagonal route accent in the left edge, matching the printed card artwork.
  setPdfColor(pdf, mixHex(routeColor, "#ffffff", 0.58), "draw");
  pdf.setLineWidth(0.65);
  pdf.line(x + width * 0.005, y + height * 0.43, x + width * 0.22, y + height * 0.005);

  // Destination block at the upper left.
  const leftX = x + width * 0.055;
  pdf.setFont("helvetica", "bold");
  pdf.setFontSize(Math.max(4.5, Math.min(6, width * 0.065)));
  setPdfColor(pdf, textColor, "text");
  pdf.text("DESTINATION", leftX, y + height * 0.105);
  const destinationText = destination.toUpperCase();
  const destinationMaxWidth = width * 0.2;
  let destinationFontSize = Math.max(7, Math.min(14, width * 0.15));
  pdf.setFontSize(destinationFontSize);
  while (pdf.getTextWidth(destinationText) > destinationMaxWidth && destinationFontSize > 7) {
    destinationFontSize = Math.max(7, destinationFontSize - 0.5);
    pdf.setFontSize(destinationFontSize);
  }
  pdf.text(destinationText, leftX, y + height * 0.19, { maxWidth: destinationMaxWidth });
  pdf.setFontSize(Math.max(5, Math.min(7, width * 0.075)));
  pdf.text(`${classLabel.toUpperCase()} TRIP PASS`, leftX, y + height * 0.255, { maxWidth: width * 0.22 });

  // Card ID is kept on one clear line in its own outlined field; serial sits directly below.
  const codeX = x + width * 0.26;
  const codeY = y + height * 0.075;
  const codeWidth = width * 0.49;
  const codeHeight = height * 0.085;
  setPdfColor(pdf, "#fffdfa", "fill");
  setPdfColor(pdf, routeColor, "draw");
  pdf.setLineWidth(0.22);
  pdf.roundedRect(codeX, codeY, codeWidth, codeHeight, 1, 1, "FD");
  pdf.setFont("helvetica", "bold");
  pdf.setFontSize(Math.max(5, Math.min(7, width * 0.075)));
  setPdfColor(pdf, textColor, "text");
  pdf.text(trip.code, codeX + codeWidth * 0.025, codeY + codeHeight * 0.68, { maxWidth: codeWidth * 0.95 });
  pdf.setFontSize(Math.max(4.5, Math.min(6, width * 0.065)));
  setPdfColor(pdf, "#526578", "text");
  pdf.text("SERIAL", codeX, y + height * 0.205);
  pdf.setFontSize(Math.max(6, Math.min(9, width * 0.095)));
  setPdfColor(pdf, textColor, "text");
  pdf.text(String(trip.serial).padStart(5, "0"), codeX + width * 0.12, y + height * 0.205);

  // Vehicle icon and trip-record label in the upper-right corner.
  const mapX = x + width * 0.81;
  const mapY = y + height * 0.07;
  const vehicleIconWidth = width * 0.052;
  const vehicleIconHeight = height * 0.075;
  setPdfColor(pdf, "#526578", "draw");
  pdf.setLineWidth(0.35);
  if (/bus/i.test(classLabel)) {
    pdf.roundedRect(mapX, mapY + vehicleIconHeight * 0.16, vehicleIconWidth, vehicleIconHeight * 0.72, 0.45, 0.45, "S");
    pdf.line(mapX + vehicleIconWidth * 0.12, mapY + vehicleIconHeight * 0.52, mapX + vehicleIconWidth * 0.88, mapY + vehicleIconHeight * 0.52);
    pdf.circle(mapX + vehicleIconWidth * 0.24, mapY + vehicleIconHeight * 0.91, vehicleIconWidth * 0.085, "S");
    pdf.circle(mapX + vehicleIconWidth * 0.76, mapY + vehicleIconHeight * 0.91, vehicleIconWidth * 0.085, "S");
  } else {
    // Compact car silhouette: roof, body, and two wheels.
    const bodyY = mapY + vehicleIconHeight * 0.52;
    pdf.line(mapX + vehicleIconWidth * 0.06, bodyY, mapX + vehicleIconWidth * 0.22, bodyY - vehicleIconHeight * 0.18);
    pdf.line(mapX + vehicleIconWidth * 0.22, bodyY - vehicleIconHeight * 0.18, mapX + vehicleIconWidth * 0.38, bodyY - vehicleIconHeight * 0.55);
    pdf.line(mapX + vehicleIconWidth * 0.38, bodyY - vehicleIconHeight * 0.55, mapX + vehicleIconWidth * 0.72, bodyY - vehicleIconHeight * 0.55);
    pdf.line(mapX + vehicleIconWidth * 0.72, bodyY - vehicleIconHeight * 0.55, mapX + vehicleIconWidth * 0.9, bodyY);
    pdf.roundedRect(mapX + vehicleIconWidth * 0.04, bodyY, vehicleIconWidth * 0.92, vehicleIconHeight * 0.29, 0.5, 0.5, "S");
    pdf.circle(mapX + vehicleIconWidth * 0.24, bodyY + vehicleIconHeight * 0.34, vehicleIconWidth * 0.085, "S");
    pdf.circle(mapX + vehicleIconWidth * 0.75, bodyY + vehicleIconHeight * 0.34, vehicleIconWidth * 0.085, "S");
  }
  pdf.setFont("helvetica", "bold");
  pdf.setFontSize(Math.max(4, Math.min(5.2, width * 0.058)));
  pdf.text(["MAAF", "TRIP RECORD"], mapX + width * 0.065, mapY + height * 0.025, { maxWidth: width * 0.12, lineHeightFactor: 1.1 });

  // Large, crisp QR panel at the lower left.
  const qrSize = Math.min(width * 0.34, height * 0.61);
  const qrX = x + width * 0.055;
  const qrY = y + height * 0.30;
  pdf.setFillColor(255, 255, 255);
  pdf.setDrawColor(224, 226, 222);
  pdf.rect(qrX - 1, qrY - 1, qrSize + 2, qrSize + 2, "FD");
  pdf.addImage(qrCode, "PNG", qrX, qrY, qrSize, qrSize, undefined, "FAST");

  // Scan target and label sit side by side, separate from the checkpoint count.
  const ringX = x + width * 0.56;
  const ringY = y + height * 0.60;
  // Match the 11 mm circle and 19 px Lucide Wifi icon in the on-screen preview.
  const ringRadius = Math.min(width * 0.06425, height * 0.10185);
  setPdfColor(pdf, mixHex(routeColor, "#ffffff", 0.3), "draw");
  pdf.setLineWidth(0.7);
  pdf.circle(ringX, ringY, ringRadius, "S");
  // Draw the preview-sized Lucide Wi-Fi silhouette from smooth vector arcs.
  setPdfColor(pdf, routeColor, "draw");
  pdf.setLineWidth(0.4);
  const wifiArcs = [
    { radius: 0.026, rise: 0.038, baseline: -0.02 },
    { radius: 0.0171, rise: 0.027, baseline: -0.002 },
    { radius: 0.0084, rise: 0.014, baseline: 0.016 },
  ];
  for (const { radius, rise: riseRatio, baseline } of wifiArcs) {
    const arcRadius = radius;
    const radiusX = width * arcRadius;
    const rise = height * riseRatio;
    const wifiBaseY = ringY + height * baseline;
    const points = Array.from({ length: 25 }, (_, index) => {
      const angle = Math.PI + (Math.PI * index) / 24;
      return [ringX + radiusX * Math.cos(angle), wifiBaseY + rise * Math.sin(angle)] as const;
    });
    for (let index = 1; index < points.length; index += 1) pdf.line(points[index - 1][0], points[index - 1][1], points[index][0], points[index][1]);
  }
  setPdfColor(pdf, routeColor, "fill");
  pdf.circle(ringX, ringY + height * 0.04, width * 0.003, "F");
  pdf.setFont("helvetica", "bold");
  pdf.setFontSize(Math.max(5, Math.min(6.5, width * 0.07)));
  setPdfColor(pdf, "#344e60", "text");
  pdf.text(["SCAN", "TO VERIFY"], x + width * 0.77, ringY - height * 0.012, { align: "left", maxWidth: width * 0.18, lineHeightFactor: 1.05 });

  pdf.setFontSize(Math.max(5, Math.min(6.5, width * 0.07)));
  setPdfColor(pdf, textColor, "text");
  pdf.text(`${checkpointCount} CHECKPOINT${checkpointCount === 1 ? "" : "S"}`, x + width * 0.68, y + height * 0.85, { align: "center" });
  setPdfColor(pdf, routeColor, "draw");
  pdf.setLineWidth(0.3);
  const footerIconX = x + width * 0.065;
  const footerIconY = y + height * 0.95;
  pdf.circle(footerIconX, footerIconY, width * 0.012, "S");
  pdf.line(footerIconX - width * 0.005, footerIconY, footerIconX - width * 0.001, footerIconY + height * 0.006);
  pdf.line(footerIconX - width * 0.001, footerIconY + height * 0.006, footerIconX + width * 0.007, footerIconY - height * 0.007);
  pdf.setFont("helvetica", "bold");
  pdf.setFontSize(Math.max(4, Math.min(5, width * 0.055)));
  setPdfColor(pdf, routeColor, "text");
  pdf.text(`ONE TRIP  ·  ${checkpointCount} CHECK${checkpointCount === 1 ? "" : "S"}`, x + width * 0.09, y + height * 0.962);
}

export function TransportCardPrint({ batchId, productionBatchId, rangeStart, vehicleClass, destination, quantity, categoryImageUrl, batchName = "", checkpointCardColor = "#3475a3", checkpointTextColor = "#15314c", checkpointBorderColor = checkpointCardColor, cardWidthMm = 85.6, cardHeightMm = 54, selectedTripId }: { batchId: number; productionBatchId?: number; rangeStart?: number; vehicleClass: string; destination: string; quantity: number; categoryImageUrl?: string; batchName?: string; checkpointCardColor?: string; checkpointTextColor?: string; checkpointBorderColor?: string; cardWidthMm?: number; cardHeightMm?: number; selectedTripId?: number }) {
  const [data, setData] = useState<BatchResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [origin, setOrigin] = useState("");
  const [goods, setGoods] = useState<GoodsInput[]>([{ description: "" }]);
  const [tripCount, setTripCount] = useState("1");
  const [qrCodes, setQrCodes] = useState<Record<number, string>>({});
  const [downloadRangeStart, setDownloadRangeStart] = useState("1");
  const [downloadRangeEnd, setDownloadRangeEnd] = useState(String(Math.min(100, Math.max(1, quantity))));
  const [printing, setPrinting] = useState(false);
  const [downloadingSide, setDownloadingSide] = useState<"front" | "backs" | null>(null);
  const [printProgress, setPrintProgress] = useState<{ percent: number; message: string } | null>(null);
  const [deletingTripKey, setDeletingTripKey] = useState<string | null>(null);
  const [queueVisibleCount, setQueueVisibleCount] = useState(5);
  const [pendingConfirmation, setPendingConfirmation] = useState<{ action: "release" | "delete"; trip: CardTrip } | null>(null);
  const Icon = icons[vehicleClass] ?? BusFront;
  const vehiclePhoto = categoryImageUrl ?? vehiclePhotos[vehicleClass] ?? vehiclePhotos.Bus;
  const classLabel = vehicleClass === "Cars" ? "Car" : vehicleClass;
  const tone = destinationTones[destination] ?? "other";
  const trips = data?.trips || emptyTrips;
  const visibleTrips = trips.slice(0, queueVisibleCount);
  const assignedCount = trips.length;
  const remainingCount = Math.max(0, quantity - assignedCount);
  const bulkLimit = Math.min(remainingCount, 1000);
  const parsedTripCount = tripCount.trim() === "" ? 0 : Number(tripCount);
  const validTripCount = Number.isSafeInteger(parsedTripCount) && parsedTripCount >= 1 && parsedTripCount <= bulkLimit;
  const readyTrips = useMemo(() => trips.filter((trip) => trip.status === "ready" && (selectedTripId === undefined || trip.id === selectedTripId)), [trips, selectedTripId]);
  const parsedRangeStart = downloadRangeStart.trim() ? Number(downloadRangeStart) : 0;
  const parsedRangeEnd = downloadRangeEnd.trim() ? Number(downloadRangeEnd) : 0;
  const validDownloadRange = Number.isSafeInteger(parsedRangeStart) && Number.isSafeInteger(parsedRangeEnd) && parsedRangeStart >= 1 && parsedRangeEnd >= parsedRangeStart && parsedRangeEnd <= quantity;
  const rangeTrips = useMemo(() => validDownloadRange ? readyTrips.filter((trip) => trip.serial >= parsedRangeStart && trip.serial <= parsedRangeEnd) : [], [readyTrips, validDownloadRange, parsedRangeStart, parsedRangeEnd]);
  const printable = rangeTrips;
  const previewTrips = useMemo(() => printable.slice(0, 10), [printable]);
  const backSheets = useMemo(() => previewTrips.length ? [previewTrips] : [], [previewTrips]);
  const cardStyle = {
    "--card-route": checkpointCardColor,
    "--card-route-mix-42": mixHex(checkpointCardColor, "#ffffff", 0.42),
    "--card-route-mix-30": mixHex(checkpointCardColor, "#ffffff", 0.3),
    "--card-route-light": mixHex(checkpointCardColor, "#ffffff", 0.88),
    "--card-route-ink": checkpointTextColor,
    "--card-route-text": checkpointTextColor,
    "--card-route-border": checkpointBorderColor,
    "--card-width-mm": `${cardWidthMm}mm`,
    "--card-height-mm": `${cardHeightMm}mm`,
  } as CSSProperties;

  async function load(): Promise<boolean> {
    setLoading(true); setError("");
    try {
      setData(await responseJson<BatchResponse>(await fetch(productionBatchId ? `/api/admin/card-trips?categoryId=${batchId}` : `/api/admin/card-trips?batchId=${batchId}`, { cache: "no-store" })));
      return true;
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not load trip records.");
      return false;
    }
    finally { setLoading(false); }
  }

  useEffect(() => { setQueueVisibleCount(5); void load(); }, [batchId]);

  useEffect(() => {
    setDownloadRangeStart("1");
    setDownloadRangeEnd(String(Math.min(100, Math.max(1, quantity))));
  }, [batchId, quantity]);

  useEffect(() => {
    if (selectedTripId === undefined) return;
    const selectedTrip = trips.find((trip) => trip.id === selectedTripId);
    if (!selectedTrip) return;
    setDownloadRangeStart(String(selectedTrip.serial));
    setDownloadRangeEnd(String(selectedTrip.serial));
  }, [selectedTripId, trips]);

  useEffect(() => { setQrCodes({}); }, [batchId]);

  useEffect(() => {
    let cancelled = false;
    const timer = window.setTimeout(() => { void buildPreviewQrs(); }, 350);
    async function buildPreviewQrs() {
      const missingTrips = previewTrips.filter((trip) => !qrCodes[trip.id]);
      if (!missingTrips.length) return;
      const result: Record<number, string> = {};
      try {
        for (let offset = 0; offset < missingTrips.length; offset += 8) {
          if (cancelled) return;
          const chunk = missingTrips.slice(offset, offset + 8);
          const generated = await Promise.all(chunk.map(async (trip) => {
            const url = new URL("/agent/card", window.location.origin);
            url.searchParams.set("code", trip.code);
            const dataUrl = await QRCode.toDataURL(url.toString(), { width: 360, margin: 1, errorCorrectionLevel: "Q", color: { dark: "#15314c", light: "#ffffff" } });
            return [trip.id, dataUrl] as const;
          }));
          for (const [tripId, dataUrl] of generated) result[tripId] = dataUrl;
        }
        if (!cancelled) setQrCodes((current) => ({ ...current, ...result }));
      } catch {
        if (!cancelled) { setNotice(""); setError("QR codes could not be prepared. Refresh this page and try again."); }
      }
    }
    return () => { cancelled = true; window.clearTimeout(timer); };
  }, [batchId, previewTrips, qrCodes]);

  async function createTrip(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!data?.nextSerial || saving || !validTripCount) return;
    setSaving(true); setError(""); setNotice("");
    try {
      const result = await responseJson<{ count: number }>(await fetch("/api/admin/card-trips", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify(productionBatchId ? { categoryId: batchId, productionBatchId, quantity: parsedTripCount, origin, items: goods } : { batchId, quantity: parsedTripCount, origin, items: goods }),
      }));
      setOrigin(""); setGoods([{ description: "" }]); setTripCount("1");
      const assignmentSummary = `${result.count.toLocaleString("en-NG")} trip card${result.count === 1 ? " is" : "s are"} ready to print.`;
      if (await load()) setNotice(`${assignmentSummary} Each QR card is reserved for its own trip record.`);
      else setError(`${assignmentSummary} The trip card queue could not be refreshed. Retry to view it.`);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "The trip could not be saved."); }
    finally { setSaving(false); }
  }

  function updateGoods(index: number, value: string) {
    setGoods((current) => current.map((item, itemIndex) => itemIndex === index ? { ...item, description: value } : item));
  }

  async function releaseTrip(trip: CardTrip) {
    setError(""); setNotice("");
    try {
      await responseJson(await fetch("/api/admin/card-trips", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ tripId: trip.id, action: "release_hold", source: trip.source }) }));
      if (await load()) setNotice("Trip released. Its current checkpoint can be completed again.");
      else setError("The trip was released, but the queue could not be refreshed. Retry to view the latest status.");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Trip could not be released."); }
  }

  async function deleteTrip(trip: CardTrip) {
    if (deletingTripKey !== null || trip.status !== "ready" || trip.verifications.length > 0) return;
    setDeletingTripKey(tripIdentity(trip)); setError(""); setNotice("");
    try {
      await responseJson(await fetch("/api/admin/card-trips", {
        method: "DELETE", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tripId: trip.id, source: trip.source }),
      }));
      if (await load()) setNotice(`Trip card ${trip.code} was deleted. Its card number is available to assign again.`);
      else setError("The trip card was deleted, but the queue could not be refreshed. Retry to view the latest cards.");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "The trip card could not be deleted."); }
    finally { setDeletingTripKey(null); }
  }

  async function confirmPendingAction() {
    if (!pendingConfirmation) return;
    const { action, trip } = pendingConfirmation;
    setPendingConfirmation(null);
    if (action === "release") await releaseTrip(trip);
    else await deleteTrip(trip);
  }

  useEffect(() => {
    if (!pendingConfirmation) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setPendingConfirmation(null);
    };
    document.addEventListener("keydown", closeOnEscape);
    return () => document.removeEventListener("keydown", closeOnEscape);
  }, [pendingConfirmation]);

  async function downloadCards(side: "front" | "backs") {
    if ((side === "backs" && (!validDownloadRange || !rangeTrips.length)) || printing) return;
    setPrinting(true);
    setDownloadingSide(side);
    setPrintProgress({ percent: 2, message: "Starting PDF preparation…" });
    setError("");
    setNotice("");
    try {
      const { jsPDF } = await import("jspdf");
      let preparedQrCodes = qrCodes;
      if (side === "backs") {
        const missingTrips = rangeTrips.filter((trip) => !preparedQrCodes[trip.id]);
        const generatedQrCodes: Record<number, string> = {};
        for (let offset = 0; offset < missingTrips.length; offset += 8) {
          const chunk = missingTrips.slice(offset, offset + 8);
          const generated = await Promise.all(chunk.map(async (trip) => {
            const url = new URL("/agent/card", window.location.origin);
            url.searchParams.set("code", trip.code);
            return [trip.id, await QRCode.toDataURL(url.toString(), { width: 360, margin: 1, errorCorrectionLevel: "Q", color: { dark: "#15314c", light: "#ffffff" } })] as const;
          }));
          for (const [tripId, dataUrl] of generated) generatedQrCodes[tripId] = dataUrl;
          const percent = 5 + Math.round((Math.min(offset + chunk.length, missingTrips.length) / missingTrips.length) * 20);
          setPrintProgress({ percent, message: `Preparing QR codes · ${Math.min(offset + chunk.length, missingTrips.length)} of ${missingTrips.length}` });
          await new Promise<void>((resolve) => window.setTimeout(resolve, 0));
        }
        preparedQrCodes = { ...preparedQrCodes, ...generatedQrCodes };
        setQrCodes(preparedQrCodes);
      }
      setPrintProgress({ percent: 28, message: "Drawing crisp card artwork…" });
      const pdf = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4", compress: true });
      const cardWidth = cardWidthMm;
      const cardHeight = cardHeightMm;
      const pageGapX = 6;
      const pageGapY = 3;
      const pageOriginX = (210 - (cardWidth * 2 + pageGapX)) / 2;
      const pageOriginY = (297 - (cardHeight * 5 + pageGapY * 4)) / 2;
      const pdfPages = side === "backs" ? Array.from({ length: Math.ceil(printable.length / 10) }, (_, index) => printable.slice(index * 10, index * 10 + 10)) : [Array.from({ length: 10 }, () => null)];
      let frontPhoto: { data: string; format: "PNG" | "JPEG" | "WEBP" } | undefined;
      if (side === "front") {
        try { frontPhoto = await imageDataUrl(vehiclePhoto); }
        catch { setNotice("The front sheet will download without the vehicle photo because the image could not be loaded."); }
      }
      for (const [pageIndex, pageTrips] of pdfPages.entries()) {
        if (pageIndex > 0) pdf.addPage("a4", "portrait");
        for (let cardIndex = 0; cardIndex < pageTrips.length; cardIndex += 1) {
          const column = cardIndex % 2;
          const row = Math.floor(cardIndex / 2);
          const x = pageOriginX + column * (cardWidth + pageGapX);
          const y = pageOriginY + row * (cardHeight + pageGapY);
          if (side === "front") drawCardFront(pdf, x, y, cardWidth, cardHeight, destination, vehicleClass, checkpointCardColor, frontPhoto);
          else {
            const trip = pageTrips[cardIndex];
            if (trip) drawCardBack(pdf, trip, preparedQrCodes[trip.id], x, y, cardWidth, cardHeight, destination, classLabel, data?.checkpointCount ?? 3, checkpointCardColor, checkpointTextColor, checkpointBorderColor);
          }
        }
        const percent = 28 + Math.round(((pageIndex + 1) / pdfPages.length) * 62);
        setPrintProgress({ percent, message: `Prepared page ${pageIndex + 1} of ${pdfPages.length}` });
        await new Promise<void>((resolve) => window.setTimeout(resolve, 0));
      }

      const safeDestination = destination.replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "");
      const safeClass = vehicleClass.replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "");
      const safeBatchName = batchName.replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "");
      const serialRange = side === "backs" ? `-Cards-${String(parsedRangeStart).padStart(4, "0")}-${String(parsedRangeEnd).padStart(4, "0")}` : "";
      const fileName = `MAAF-${safeBatchName ? `${safeBatchName}-` : ""}${safeDestination}-${safeClass}${serialRange}-${side === "front" ? "10-Front-Sheet" : "Unique-Backs"}.pdf`;
      setPrintProgress({ percent: 93, message: "Finalizing your PDF…" });
      if (window.MaafPdfBridge) {
        const base64 = pdf.output("datauristring").split(",", 2)[1];
        setPrintProgress({ percent: 97, message: "Saving PDF to Downloads…" });
        const result = window.MaafPdfBridge.savePdf(fileName, base64);
        if (!result || result.startsWith("ERROR:")) throw new Error(result?.replace(/^ERROR:/, "") || "The PDF could not be saved to Downloads.");
        setNotice(side === "front" ? "The 10-copy front sheet saved to your Downloads folder." : `Card backs ${parsedRangeStart}–${parsedRangeEnd} saved to your Downloads folder.`);
      } else {
        setPrintProgress({ percent: 97, message: "Starting PDF download…" });
        pdf.save(fileName);
        setNotice(side === "front" ? "The 10-copy front sheet PDF is ready." : `Card backs ${parsedRangeStart}–${parsedRangeEnd} are ready. Each back keeps its own QR code and serial number.`);
      }
      setPrintProgress({ percent: 100, message: "PDF ready" });
    } catch (cause) {
      setPrintProgress(null);
      setNotice("");
      setError(cause instanceof Error ? cause.message : "The PDF could not be created. Please try again.");
    } finally {
      setPrinting(false);
      setDownloadingSide(null);
      window.setTimeout(() => setPrintProgress(null), 1400);
    }
  }

  return <main className={`card-print-workspace print-tone-${tone}`} style={cardStyle}>
      <header className="card-print-toolbar"><Link href="/dashboard/fleet-registry" className="card-print-back"><ArrowLeft size={17}/> Fleet registry</Link><div className="card-print-toolbar-title"><span className="eyebrow">{batchName || "TRIP CARD SETUP"}</span><b>{vehicleClass} <i/> {destination}</b></div><div className="card-print-download-actions"><button className="button button-secondary" onClick={() => void downloadCards("front")} disabled={printing}><Printer size={15}/>{printing && downloadingSide === "front" ? "Preparing front sheet…" : "Download 10-front sheet"}</button></div></header>
    <section className="card-print-info panel"><div className="card-print-title-icon"><Icon size={22}/></div><div><span className="eyebrow">ONE QR · ONE LOAD · {data?.checkpointCount ?? 3} CHECK{(data?.checkpointCount ?? 3) === 1 ? "" : "S"}</span><h1>{destination} {classLabel} Trip Cards</h1><p>Assign each card to a declared route and load before printing. Completed cards are permanently closed.</p></div><span className="card-print-count"><CheckCircle2 size={15}/>{loading ? "Loading stock" : `${remainingCount.toLocaleString("en-NG")} remaining · ${assignedCount.toLocaleString("en-NG")} assigned`}</span></section>

    {(error || notice) && <div className="card-print-feedback">
      {error && <div className="card-trip-inline-error card-trip-admin-error" role="alert"><ShieldAlert size={17}/><span>{error}</span><button className="button button-secondary button-small" onClick={() => { setNotice(""); void load(); }}><RefreshCw size={14}/> Retry</button></div>}
      {!error && notice && <div className="transport-card-notice card-print-notice" role="status"><CheckCircle2 size={16}/>{notice}</div>}
    </div>}
    {printProgress && <section className="card-print-download-progress" role="status" aria-live="polite" aria-label={`PDF preparation ${printProgress.percent}%`}>
      <div className="card-print-download-progress-heading"><span><b>{printing ? "Preparing your PDF" : "PDF ready"}</b><small>{printProgress.message}</small></span><strong>{printProgress.percent}%</strong></div>
      <div className="card-print-download-progress-track" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={printProgress.percent} aria-label="PDF preparation progress"><span style={{ width: `${printProgress.percent}%` }}/></div>
    </section>}

    <section className="card-print-range-panel" aria-label="Choose card download range">
      <div className="card-print-range-heading"><div><b>Download card backs by serial range</b><span>{selectedTripId === undefined ? "Choose which assigned cards to include. For example, 1 to 100 downloads the first 100 cards." : "This print view is limited to the selected trip card."}</span></div>{selectedTripId === undefined && <button type="button" className="button button-secondary button-small" onClick={() => { setDownloadRangeStart("1"); setDownloadRangeEnd(String(quantity)); }} disabled={printing || quantity < 1}>Select full batch</button>}</div>
      <div className="card-print-range-controls">
        <label>From card<input type="number" inputMode="numeric" min={1} max={quantity} value={downloadRangeStart} onChange={(event) => setDownloadRangeStart(event.target.value)} disabled={printing || selectedTripId !== undefined}/></label>
        <span className="card-print-range-dash" aria-hidden="true">to</span>
        <label>To card<input type="number" inputMode="numeric" min={1} max={quantity} value={downloadRangeEnd} onChange={(event) => setDownloadRangeEnd(event.target.value)} disabled={printing || selectedTripId !== undefined}/></label>
        <span className="card-print-range-summary">{!validDownloadRange ? `Enter a range from 1 to ${quantity.toLocaleString("en-NG")}.` : `${rangeTrips.length.toLocaleString("en-NG")} assigned card${rangeTrips.length === 1 ? "" : "s"} in range`}</span>
        <button className="button button-primary" onClick={() => void downloadCards("backs")} disabled={!validDownloadRange || !rangeTrips.length || printing}><Printer size={15}/>{printing && downloadingSide === "backs" ? "Preparing backs…" : `Download selected backs · ${rangeTrips.length}`}</button>
      </div>
    </section>

    <section className="card-trip-admin-layout">
      <form className="card-trip-panel card-trip-create" onSubmit={createTrip} aria-busy={saving}>
        <div className="card-trip-panel-heading"><span><Package size={18}/></span><div><h2>Prepare a trip card</h2><p>Set the departure point and declare the goods on this trip.</p></div></div>
        <div className={`card-trip-card-reservation${remainingCount === 0 ? " is-empty" : ""}`}><b>{data?.nextSerial ? `MAAF-BCH${String(rangeStart ?? batchId).padStart(4, "0")} · Card ${String(data.nextSerial).padStart(4, "0")}` : "No unassigned card numbers"}</b><span>{data?.nextSerial ? `Next available card ${data.nextSerial} · ${remainingCount.toLocaleString("en-NG")} cards remain` : "This allocation is fully assigned"}</span></div>
        <label className="card-trip-form-field">Travelling from<input value={origin} onChange={(event) => setOrigin(event.target.value)} placeholder="Departure location" maxLength={120} required/></label>
        <label className="card-trip-form-field">Number of cards<input type="number" inputMode="numeric" min={1} max={Math.max(1, bulkLimit)} value={tripCount} onChange={(event) => setTripCount(event.target.value)} onBlur={() => setTripCount((current) => { const value = Number(current); return String(Number.isFinite(value) ? Math.min(Math.max(1, Math.trunc(value)), Math.max(1, bulkLimit)) : 1); })} disabled={!remainingCount} required/><small>Use the same route and goods for up to {bulkLimit.toLocaleString("en-NG")} cards at once.</small></label>
        <div className="card-trip-goods-editor"><div className="card-trip-editor-title"><div><b>Goods on this trip</b><span>Add each different item as a separate line.</span></div><button type="button" className="card-trip-add-item" onClick={() => setGoods((current) => [...current, { description: "" }])} disabled={goods.length >= 20}><CirclePlus size={15}/> Add item</button></div>
          {goods.map((item, index) => <div className="card-trip-goods-input-row card-trip-goods-description-only" key={index}><label>Goods<input value={item.description} onChange={(event) => updateGoods(index, event.target.value)} placeholder="e.g. Rice" maxLength={160} required/></label>{goods.length > 1 && <button type="button" className="card-trip-remove-item" aria-label="Remove goods item" onClick={() => setGoods((current) => current.filter((_, itemIndex) => itemIndex !== index))}><X size={16}/></button>}</div>)}
        </div>
        <button className="button button-primary card-trip-create-submit" disabled={saving || loading || !data?.nextSerial || !validTripCount}>{saving ? <LoaderCircle className="spin" size={16}/> : <Check size={16}/>} {saving ? `Preparing ${parsedTripCount || 0} trip${parsedTripCount === 1 ? "" : "s"}…` : `Prepare ${parsedTripCount || 0} trip${parsedTripCount === 1 ? "" : "s"}`}</button>
        <p className="card-trip-create-note">Each card gets its own QR and is permanently linked to these trip details.</p>
      </form>

      <section className="card-trip-panel card-trip-admin-list"><div className="card-trip-panel-heading"><span><Printer size={18}/></span><div><h2>Trip card queue</h2><p>Cards ready for print and trips requiring admin review.</p></div><span className="card-trip-queue-count">{trips.length}</span></div>
        {loading ? <div className="card-trip-queue-empty"><LoaderCircle className="spin"/> Loading trip records…</div> : trips.length === 0 ? <div className="card-trip-queue-empty"><Package size={22}/><b>No trip cards prepared</b><span>Assign a route and goods to the next card number.</span></div> : <div className="card-trip-queue-list">{visibleTrips.map((trip) => <article className={`card-trip-queue-item state-${trip.status}`} key={tripIdentity(trip)}><div className="card-trip-queue-top"><div><b>{trip.code}</b><span>{trip.vehicle_class} · {trip.items.map((item: CardTripItem) => item.description).join(", ")}</span></div><span className={`card-trip-queue-status status-${trip.status}`}>{trip.status.replace("_", " ")}</span></div><div className="card-trip-queue-route-row"><p>{trip.origin} <b>→</b> {trip.destination}</p>{trip.status === "ready" && trip.verifications.length === 0 && <button type="button" className="card-trip-delete-button" aria-label={`Delete trip card ${trip.code}`} title="Delete this card assignment so it can be redone" disabled={deletingTripKey !== null} onClick={() => setPendingConfirmation({ action: "delete", trip })}>{deletingTripKey === tripIdentity(trip) ? <LoaderCircle className="spin" size={15}/> : <Trash2 size={15}/>}</button>}</div><div className="card-trip-queue-foot"><span>{Math.min(data?.checkpointCount ?? 3, trip.verifications.filter((item) => item.outcome === "verified").length)}/{data?.checkpointCount ?? 3} agent checks complete</span>{trip.status === "ready" ? <span className="card-trip-print-ready"><CheckCircle2 size={14}/> Ready to print</span> : trip.status === "on_hold" ? <button className="button button-secondary button-small" onClick={() => setPendingConfirmation({ action: "release", trip })}>Review and release</button> : trip.status === "completed" ? <span className="card-trip-closed-label">Card permanently closed</span> : <span>Trip in progress</span>}</div>{trip.status === "on_hold" && trip.verifications.filter((item) => item.outcome === "flagged").slice(-1).map((item, index) => <div className="card-trip-flag-note" key={index}><ShieldAlert size={14}/><span><b>{item.agent_name} flagged this trip:</b> {item.notes}</span></div>)}</article>)}</div>}
        {!loading && queueVisibleCount < trips.length && <button type="button" className="card-trip-load-more" onClick={() => setQueueVisibleCount((count) => Math.min(count + 5, trips.length))}>Load more cards <span>({(trips.length - queueVisibleCount).toLocaleString("en-NG")} remaining)</span><ChevronDown size={15}/></button>}
        <div className="card-trip-print-summary"><Printer size={16}/><span><b>{printable.length} card{printable.length === 1 ? "" : "s"} ready to print</b><small>Print sheets include only assigned trip cards that have not started checkpoint verification.</small></span></div>
      </section>
    </section>

    <section className="card-print-preview">
      <header className="card-print-preview-heading"><div><h2>Print preview</h2><p>Previewing the first {Math.min(10, printable.length)} selected backs. The PDF includes every assigned card in the selected range.</p></div><span>{printable.length} backs selected</span></header>
      <div className="print-document" aria-label={`${printable.length} assigned ${vehicleClass} trip cards for ${destination}`}>
        <section className="print-sheet print-front-sheet"><h3>Shared front master · 10 copies per A4 sheet</h3><div className="print-side print-front-master" style={cardStyle}><div className="print-fronts-grid">{Array.from({ length: 10 }, (_, index) => <article className="physical-card card-front" key={`front-${index}`}><div className="card-front-sky"><img className="card-vehicle-photo" src={vehiclePhoto} alt={`${vehicleClass} on the road`}/><span className="card-front-pill"><b>TRANSPORT</b><i/> <strong>{destination.toUpperCase()}</strong></span><span className="card-vehicle-label">{vehicleClass.toUpperCase()}</span></div></article>)}</div></div></section>
        {backSheets.map((sheet, sheetIndex) => <section className="print-sheet print-backs-sheet" key={sheetIndex}><h3>Unique backs · sheet {sheetIndex + 1} of {backSheets.length} · up to 10 per page</h3><div className="print-side print-backs-side" style={cardStyle}><div className="print-backs-grid">{sheet.map((trip) => <article className="physical-card card-back" key={`back-${trip.id}`}>
          <div className="card-back-heading"><div><span className="card-meta-label">DESTINATION</span><b>{destination.toUpperCase()}</b><strong>{classLabel.toUpperCase()} TRIP PASS</strong></div><div className="card-back-identifiers"><strong className="card-visible-id" aria-label={`Card ID ${trip.code}`}>{trip.code}</strong><span className="card-serial-label">SERIAL <b>{String(trip.serial).padStart(5, "0")}</b></span></div><span className="card-multimodal"><BusFront size={12}/><span>MAAF<br/>TRIP RECORD</span></span></div>
          <div className="card-back-content"><div className="card-qr-block"><img src={qrCodes[trip.id]} alt={`Scan trip card ${trip.code}`}/></div><div className="card-tap-area"><span className="tap-rings"><Wifi size={25}/></span><span className="tap-copy">SCAN<br/><b>TO VERIFY</b></span><strong className="checkpoint-count">{data?.checkpointCount ?? 3} CHECKPOINT{(data?.checkpointCount ?? 3) === 1 ? "" : "S"}</strong></div></div>
          <div className="card-security-strip"><CheckCircle2 size={10}/> ONE TRIP · {data?.checkpointCount ?? 3} CHECK{(data?.checkpointCount ?? 3) === 1 ? "" : "S"}</div>
        </article>)}</div></div></section>)}
      </div>
    </section>
    {pendingConfirmation && <div className="card-trip-confirm-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setPendingConfirmation(null); }}><section className="card-trip-confirm-dialog" role="alertdialog" aria-modal="true" aria-labelledby="card-trip-confirm-title" aria-describedby="card-trip-confirm-description"><div className={`card-trip-confirm-icon${pendingConfirmation.action === "delete" ? " is-delete" : " is-release"}`}>{pendingConfirmation.action === "delete" ? <Trash2 size={21}/> : <ShieldAlert size={21}/>}</div><button type="button" className="card-trip-confirm-close" aria-label="Close confirmation" onClick={() => setPendingConfirmation(null)}><X size={18}/></button><span className="eyebrow">{pendingConfirmation.action === "delete" ? "REMOVE CARD ASSIGNMENT" : "ADMIN REVIEW"}</span><h2 id="card-trip-confirm-title">{pendingConfirmation.action === "delete" ? "Delete this trip card?" : "Release this trip?"}</h2><p id="card-trip-confirm-description">{pendingConfirmation.action === "delete" ? <>Card <b>{pendingConfirmation.trip.code}</b> will be removed from this queue, and its card number can be assigned again.</> : <>This clears the admin hold and allows the trip to continue from its current checkpoint. The existing checkpoint record will remain.</>}</p><div className="card-trip-confirm-record"><span>{pendingConfirmation.trip.vehicle_class} · {pendingConfirmation.trip.origin} → {pendingConfirmation.trip.destination}</span><b>{pendingConfirmation.trip.code}</b></div><div className="card-trip-confirm-actions"><button type="button" className="button button-secondary" onClick={() => setPendingConfirmation(null)}>Cancel</button><button type="button" className={`button ${pendingConfirmation.action === "delete" ? "button-danger" : "button-primary"}`} onClick={() => void confirmPendingAction()}>{pendingConfirmation.action === "delete" ? <><Trash2 size={15}/> Delete card</> : <><Check size={15}/> Release trip</>}</button></div></section></div>}
  </main>;
}
