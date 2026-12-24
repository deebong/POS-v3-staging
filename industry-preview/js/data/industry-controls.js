// Built-in controls only. Disabling a tool never deletes inventory or sales.
export function industryEnabled(settings = {}, tool) {
  const key = { clothing:"industryClothingEnabled", computer:"industryComputerEnabled" }[tool];
  return !!key && settings[key] !== "false";
}
export function validateIndustrySwitch(value) {
  if (value !== "true" && value !== "false") throw new Error("Invalid industry tool setting.");
  return value;
}
