// Reviewed, optional restaurant table references. No executable plugins are loaded.
export function validateTableService(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw) || typeof raw.enabled !== "boolean" ||
      !Array.isArray(raw.tables) || raw.tables.length > 50) throw new Error("Invalid table service settings.");
  const tables = raw.tables.map(x => {
    if (typeof x !== "string") throw new Error("Invalid table name.");
    const name = x.trim();
    if (!name || [...name].length > 32 || /[\x00-\x1f\x7f·]/.test(name)) throw new Error("Use table names of 1–32 characters.");
    return name;
  });
  if (new Set(tables).size !== tables.length || (raw.enabled && !tables.length))
    throw new Error("Enter unique table names before enabling table service.");
  const cats=raw.menuCategories ?? [];
  if(!Array.isArray(cats) || cats.length>50) throw new Error("Invalid menu categories.");
  const menuCategories=cats.map(c=>{
    if(typeof c!=="string" || !c.trim() || c.trim().length>60 || /[\x00-\x1f\x7f]/.test(c.trim()))
      throw new Error("Invalid menu category.");
    return c.trim();
  });
  if(new Set(menuCategories).size!==menuCategories.length) throw new Error("Duplicate menu category.");
  const result={ enabled: raw.enabled, tables, menuCategories };
  if(JSON.stringify(result).length>3000) throw new Error("Table and menu settings are too long.");
  return result;
}
export function tableServiceConfig(settings = {}) {
  try { return validateTableService(JSON.parse(settings.pluginTableService || '{"enabled":false,"tables":[]}')); }
  catch { return { enabled: false, tables: [], menuCategories: [] }; }
}
export function tableServiceNote(settings, selection, note = "") {
  if (selection == null) return String(note || "").trim().slice(0, 200);
  const cfg = tableServiceConfig(settings);
  if (!cfg.enabled || typeof selection.table !== "string" || !cfg.tables.includes(selection.table))
    throw new Error("Choose an available table.");
  return ("Table: " + selection.table + (note ? " · " + String(note).trim() : "")).slice(0, 200);
}

export function tableServiceLabel(note) {
  if (typeof note !== "string" || !note.startsWith("Table: ")) return "";
  return note.slice(7).split(" · ")[0].trim();
}
