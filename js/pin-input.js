// Enforce numeric PIN entry in dynamically rendered dialogs and the installer.
(() => {
  "use strict";
  const ids = new Set(["returnPin", "iAdminPin", "iAdminPin2", "staffPin", "loginPin", "sfPin", "newStaffPin", "approvalPin"]);
  const isPin = (el) => el instanceof HTMLInputElement && el.type === "password" && ids.has(el.id);
  const digits = (value) => String(value).replace(/[^0-9]/g, "");
  const configure = (el) => {
    el.inputMode = "numeric";
    el.pattern = "[0-9]{4,12}";
    el.maxLength = 12;
  };
  document.addEventListener("focusin", (event) => {
    if (isPin(event.target)) configure(event.target);
  }, true);
  document.addEventListener("beforeinput", (event) => {
    if (!isPin(event.target)) return;
    configure(event.target);
    // Reject invalid typed characters. Paste and autofill are normalized on input.
    if (event.inputType === "insertText" && event.data && /[^0-9]/.test(event.data)) event.preventDefault();
  }, true);
  document.addEventListener("input", (event) => {
    const el = event.target;
    if (!isPin(el)) return;
    configure(el);
    const raw = el.value;
    const clean = digits(raw).slice(0, 12);
    if (clean === raw) return;
    const start = el.selectionStart;
    const end = el.selectionEnd;
    el.value = clean;
    if (start !== null && end !== null) {
      el.setSelectionRange(Math.min(digits(raw.slice(0, start)).length, clean.length),
        Math.min(digits(raw.slice(0, end)).length, clean.length));
    }
  }, true);
})();
