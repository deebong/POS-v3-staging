// Online staff authentication bridge. Local IndexedDB remains the offline authority when the POS is disconnected.
import { getConfig } from "./data/backend.js";
import { createSheetsAdapter } from "./data/sheets-adapter.js";
import { derivePinHash } from "./staff.js";

const TOKEN_KEY = "marvels.auth.token";
const DEVICE_KEY = "marvels.auth.device";
const LEGACY_TOKEN_KEY = ["fresh", "mart.auth.token"].join("");
const LEGACY_DEVICE_KEY = ["fresh", "mart.auth.device"].join("");
function migrateLegacyAuthKeys() {
  try {
    if (!localStorage.getItem(TOKEN_KEY) && localStorage.getItem(LEGACY_TOKEN_KEY)) localStorage.setItem(TOKEN_KEY, localStorage.getItem(LEGACY_TOKEN_KEY));
    if (!localStorage.getItem(DEVICE_KEY) && localStorage.getItem(LEGACY_DEVICE_KEY)) localStorage.setItem(DEVICE_KEY, localStorage.getItem(LEGACY_DEVICE_KEY));
    if (!sessionStorage.getItem(TOKEN_KEY) && sessionStorage.getItem(LEGACY_TOKEN_KEY)) sessionStorage.setItem(TOKEN_KEY, sessionStorage.getItem(LEGACY_TOKEN_KEY));
    localStorage.removeItem(LEGACY_TOKEN_KEY);
    localStorage.removeItem(LEGACY_DEVICE_KEY);
    sessionStorage.removeItem(LEGACY_TOKEN_KEY);
  } catch { /* Storage can be unavailable in restricted browser contexts. */ }
}
migrateLegacyAuthKeys();
const challengeCache = new Map();

export function prefetchAuthChallenge(username) {
  const key = String(username || "").trim().toLowerCase();
  if (!key) return Promise.reject(new Error("Username is required."));
  const cached = challengeCache.get(key);
  if (cached && Date.now() - cached.startedAt < 120000) return cached.promise;
  if (cached) challengeCache.delete(key);
  const entry = { startedAt: Date.now(), promise: null };
  entry.promise = adapter().authChallenge({ username: key }).catch((error) => {
    if (challengeCache.get(key) === entry) challengeCache.delete(key);
    throw error;
  });
  challengeCache.set(key, entry);
  return entry.promise;
}

async function challengeForLogin(username) {
  const key = String(username || "").trim().toLowerCase();
  const cached = challengeCache.get(key);
  if (cached && Date.now() - cached.startedAt < 120000) {
    try {
      const challenge = await cached.promise;
      if (challengeCache.get(key) === cached) challengeCache.delete(key);
      return challenge;
    } catch (error) {
      if (challengeCache.get(key) === cached) challengeCache.delete(key);
      throw error;
    }
  }
  if (cached) challengeCache.delete(key);
  const pending=prefetchAuthChallenge(key);
  challengeCache.delete(key);
  return pending;
}

function deviceId() {
  let id = localStorage.getItem(DEVICE_KEY);
  if (!id) { id = crypto.randomUUID ? crypto.randomUUID() : `device-${Date.now()}-${Math.random().toString(36).slice(2)}`; localStorage.setItem(DEVICE_KEY, id); }
  return id;
}
function adapter() {
  const cfg = getConfig();
  if (!cfg.url) throw new Error("Google Sheets is not connected.");
  return createSheetsAdapter(cfg);
}
export function getAuthToken() { return localStorage.getItem(TOKEN_KEY) || sessionStorage.getItem(TOKEN_KEY) || ""; }
export function clearAuthToken() { localStorage.removeItem(TOKEN_KEY); sessionStorage.removeItem(TOKEN_KEY); window.dispatchEvent(new Event("marvels:clear-private-images")); }
export function setAuthToken(token) { if(!token)throw new Error("Missing server session token."); if (getAuthToken() !== token) window.dispatchEvent(new Event("marvels:clear-private-images")); localStorage.setItem(TOKEN_KEY,token);sessionStorage.removeItem(TOKEN_KEY); }
export function hasOnlineAuth() { return !!getAuthToken(); }

export async function authStatus() {
  return adapter().authStatus();
}
export async function fetchStaffDirectory() {
  return adapter().authDirectory();
}

export async function onlineLogin(username, pin, options = {}) {
  const api = adapter();
  const localHash = options.pinHash || "";
  const challenge = await challengeForLogin(username);
  const nonce = challenge.nonce;
  if (!nonce) throw new Error("Missing server sign-in challenge.");
  let pinHash = localHash, verifier = null;
  if (!pinHash) {
    pinHash = await derivePinHash(pin, challenge.pinSalt, challenge.pinIterations);
    verifier = { pinHash, pinSalt: challenge.pinSalt, pinIterations: challenge.pinIterations || 120000 };
  }
  const response = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`${pinHash}:${nonce}`));
  const hex = [...new Uint8Array(response)].map((b) => b.toString(16).padStart(2, "0")).join("");
  const result = await api.authLogin({ username, nonce, response: hex, deviceId: deviceId() });
  if (!options.deferToken) setAuthToken(result.token);
  const staff = options.cacheVerifier && verifier ? { ...result.staff, ...verifier } : result.staff;
  return options.deferToken ? { ...staff, authToken: result.token } : staff;
}
export async function onlineLogout() {
  const token = getAuthToken();
  // Remove the credential from this browser immediately; the server revocation
  // request carries the captured token and must not block local logout.
  clearAuthToken();
  if (!token) return;
  await adapter().authLogout({ authToken: token });
}

export async function syncStaffToServer(users, setupCode = "") {
  const result = await adapter().authSyncStaff({ users, setupCode, deviceId: deviceId() });
  for (const user of users) challengeCache.delete(String(user.username || "").toLowerCase());
  return result;
}
