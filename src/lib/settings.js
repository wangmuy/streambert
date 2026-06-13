// ── Settings store (portable JSON file, no Electron dependency) ────────────────
// Replaces Electron's safeStorage + localStorage for server mode.
// Secrets stored as plain base64 (same as Electron's safeStorage fallback).

const fs = require("fs");
const path = require("path");

const DATA_DIR = process.env.STREAMBERT_DATA_DIR || path.join(process.cwd(), "userData");
const SETTINGS_FILE = path.join(DATA_DIR, "settings.json");
const SECURE_FILE = path.join(DATA_DIR, "secure-store.json");

function ensureDir() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

// ── Simple settings (key/value, JSON) ──

function readSettings() {
  ensureDir();
  try {
    return JSON.parse(fs.readFileSync(SETTINGS_FILE, "utf8"));
  } catch {
    return {};
  }
}

function writeSettings(data) {
  ensureDir();
  fs.writeFileSync(SETTINGS_FILE, JSON.stringify(data, null, 2), "utf8");
}

function getSetting(key) {
  return readSettings()[key] ?? null;
}

function setSetting(key, value) {
  const data = readSettings();
  data[key] = value;
  writeSettings(data);
}

function getAllSettings() {
  return readSettings();
}

function setAllSettings(data) {
  writeSettings(data || {});
}

// ── Secure store (base64-encoded, no OS keychain) ──

function readSecureStore() {
  ensureDir();
  try {
    return JSON.parse(fs.readFileSync(SECURE_FILE, "utf8"));
  } catch {
    return {};
  }
}

function writeSecureStore(data) {
  ensureDir();
  fs.writeFileSync(SECURE_FILE, JSON.stringify(data), "utf8");
}

function secureGet(key) {
  const store = readSecureStore();
  const raw = store[key];
  if (!raw) return null;
  try {
    return Buffer.from(raw, "base64").toString("utf8");
  } catch {
    return null;
  }
}

function secureSet(key, value) {
  const store = readSecureStore();
  if (value === null || value === undefined || value === "") {
    delete store[key];
  } else {
    store[key] = Buffer.from(value, "utf8").toString("base64");
  }
  writeSecureStore(store);
}

module.exports = {
  getSetting,
  setSetting,
  getAllSettings,
  setAllSettings,
  secureGet,
  secureSet,
  DATA_DIR,
};
