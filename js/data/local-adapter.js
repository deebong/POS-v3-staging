// "This PC only" mode: the engine runs in the browser, data is stored in IndexedDB on this computer.
import * as engine from "./engine.js";
import { idb } from "./idb.js";
import { DEFAULT_SETTINGS } from "./logic.js";
import { buildDemoDb } from "./sample.js";
import { buildIndustryShowroom } from "./showroom-data.js";
import { showroomRestaurant } from "./showroom-restaurant.js";

const KEY = "local.db";
const LEGACY_KEY = "pos.demo.db.v1"; // earlier versions kept demo data in localStorage

const valid = (db) => db && Array.isArray(db.products) && Array.isArray(db.sales) && Array.isArray(db.saleItems);
const changed = () => window.dispatchEvent(new CustomEvent("pos:local-change"));

/** Reads the local database without creating an adapter (used when offering to upload it to a sheet). */
export async function peekLocalDb() {
  const db = await idb.get(KEY).catch(() => null);
  return valid(db) ? db : null;
}

export async function createLocalAdapter() {
  let db = await idb.get(KEY);
  if (!valid(db)) {
    try {
      const legacy = JSON.parse(localStorage.getItem(LEGACY_KEY) || "null");
      if (valid(legacy)) db = legacy;
    } catch {
      /* ignore */
    }
    if (!valid(db)) db = window.__MARVELS_SHOWROOM__ ? buildIndustryShowroom(window.__MARVELS_SHOWROOM__.industry) : buildDemoDb();
    db.movements ||= [];
    await idb.set(KEY, db);
    localStorage.removeItem(LEGACY_KEY);
  }

  async function save() {
    try {
      await idb.set(KEY, db);
    } catch (e) {
      db = (await idb.get(KEY)) || db; // discard the unsaved change
      throw new Error("Couldn't save on this PC: " + (e.message || "storage error"));
    }
    changed();
  }

  // Engine functions validate before they mutate, so a thrown error leaves the data untouched.
  const run = (fn) => async (arg) => {
    const res = fn(db, arg || {});
    await save();
    return structuredClone(res);
  };

  return {
    kind: "local",
    ping: async () => ({ spreadsheetName: "This PC", spreadsheetUrl: "" }),
    bootstrap: async (opts) => structuredClone({...engine.bootstrap(db, opts || {}),
      ...(window.__MARVELS_SHOWROOM__ ? {version:"3.0.2",features:["adaptive-table-v1","restaurant-kitchen-v1","restaurant-reservations-v1","restaurant-auto-kitchen-v1"]} : {})}),
    restaurantManage: window.__MARVELS_SHOWROOM__ ? run(showroomRestaurant) : undefined,
    saveProduct: run(engine.saveProduct),
    updateProductTax: run(engine.updateProductTax),
    deleteProduct: run(engine.deleteProduct),
    adjustStock: run((d, a) => engine.adjustStock(d, a, { allowBatchReceipt: true })),
    importProducts: run(engine.importProducts),
    checkout: run((d, a) => engine.checkout(d, a)),
    updateDelivery: run(engine.updateDelivery),
    restoreLocalReturn: run(engine.restoreLocalReturn),
    voidSale: run((d, a) => engine.voidSale(d, a)),
    getSale: async (arg) => structuredClone(engine.getSale(db, arg || {})),
    saveCustomer: run(engine.saveCustomer),
    saveSettings: run(engine.saveSettings),
    importBulk: run(engine.importBulk),
    // No cloud in this mode: the (already resized) photo is stored with the product on this PC.
    uploadImage: async ({ dataUrl }) => ({ url: dataUrl, local: true }),
    auditAppend: async ({ event }) => ({ local: true, event }),
    status: () => ({ mode: "local", online: navigator.onLine, pending: 0 }),
    exportData: async () => ({ app: "marvels-pos", format: 1, mode: "local", exportedAt: new Date().toISOString(), local: db }),
    async importData(data) {
      if (!data || !["marvels-pos", ["fresh", "mart-pos"].join("")].includes(data.app) || data.mode !== "local" || !valid(data.local)) {
        throw new Error("This file isn't a “This PC only” backup of Marvels POS");
      }
      db = { movements: [], settings: {}, ...data.local };
      await save();
      return { restored: db.sales.length };
    },
    async resetDemo() {
      db = window.__MARVELS_SHOWROOM__ ? buildIndustryShowroom(window.__MARVELS_SHOWROOM__.industry) : buildDemoDb();
      await save();
    },
    async startFresh() {
      db = { ...engine.emptyDb(), settings: { ...DEFAULT_SETTINGS } };
      await save();
      return { fresh: true };
    },
  };
}

