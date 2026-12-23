// Warranty terms are captured on the original sale item.
import { businessDayKey } from "./logic.js";

export function warrantyForItem(item, sale, now = new Date(), zone = "Asia/Kolkata") {
  const months = Number(item?.warrantyMonths || 0);
  if (!item?.deviceSerial || !Number.isInteger(months) || months < 1 || months > 120) return null;
  const sold = new Date(sale?.createdAt);
  if (!Number.isFinite(sold.getTime())) return null;
  const start = businessDayKey(sold, zone);
  const [y,m,d] = start.split("-").map(Number);
  const target = new Date(Date.UTC(y, m-1+months, 1));
  const last = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth()+1, 0)).getUTCDate();
  target.setUTCDate(Math.min(d,last));
  const end = target.toISOString().slice(0,10);
  const today = businessDayKey(now, zone);
  const status = sale.status === "voided" ? "Voided sale" : today < start ? "Not started" : today < end ? "In warranty" : "Expired";
  return { serial:item.deviceSerial, months, start, end, status };
}

export function serialMatches(expected, entered) {
  return !!expected && String(expected).trim().toUpperCase() === String(entered || "").trim().toUpperCase();
}

/** Validate and retain the terms captured when a serialized item was sold. */
export function saleDeviceSnapshot(item) {
  const raw = String(item?.deviceSerial || "").trim();
  if (!raw) return { deviceSerial: "", warrantyMonths: 0 };
  const serial = raw.toUpperCase(), months = Number(item.warrantyMonths || 0);
  if (raw.length > 40 || serial !== String(item.sku || "").trim().toUpperCase() ||
      Number(item.qty) !== 1 || !Number.isInteger(months) || months < 0 || months > 120)
    throw new Error("Invalid serialized sale item.");
  return { deviceSerial: serial, warrantyMonths: months };
}
