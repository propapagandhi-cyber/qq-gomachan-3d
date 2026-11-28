// Durable local persistence & portable backup/restore for "さわれる！QQゴマちゃん 3D".
// Combines localStorage + IndexedDB mirroring, navigator.storage.persist(), and
// copyable backup codes ("GOMA1:...") / JSON file export so users never lose their Gomachan.

import { STORAGE_KEY } from "./config.js";
import { normalizeState } from "./core.js";

const IDB_NAME = "qq_gomachan_3d_db";
const IDB_STORE = "saves";
const IDB_KEY = "primary";
const BACKUP_PREFIX = "GOMA1:";

// Pure UTF-8 <-> Base64URL helpers that work in both Browser and Node.js
function utf8ToBase64Url(str) {
  const bytes = new TextEncoder().encode(str);
  let binary = "";
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  const b64 = btoa(binary);
  return b64.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function base64UrlToUtf8(b64url) {
  let b64 = b64url.replace(/-/g, "+").replace(/_/g, "/");
  while (b64.length % 4 !== 0) {
    b64 += "=";
  }
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new TextDecoder().decode(bytes);
}

/**
 * Encodes a Gomachan state object into a compact, copyable backup code ("GOMA1:...").
 */
export function encodeBackupCode(state) {
  const normalized = normalizeState(state, state?.lastUpdatedAt || Date.now());
  return BACKUP_PREFIX + utf8ToBase64Url(JSON.stringify(normalized));
}

/**
 * Decodes either a "GOMA1:..." backup code or raw JSON string into a normalized state.
 * Throws a user-friendly Error if the input is invalid.
 */
export function decodeBackupData(rawText, nowMs = Date.now()) {
  if (typeof rawText !== "string" || !rawText.trim()) {
    throw new Error("バックアップデータが空です。");
  }
  const trimmed = rawText.trim();
  let jsonText = trimmed;
  if (trimmed.startsWith(BACKUP_PREFIX)) {
    try {
      jsonText = base64UrlToUtf8(trimmed.slice(BACKUP_PREFIX.length).replace(/\s+/g, ""));
    } catch (_) {
      throw new Error("引き継ぎコードの形式が正しくありません。");
    }
  }

  let parsed;
  try {
    parsed = JSON.parse(jsonText);
  } catch (_) {
    throw new Error("データの読み込みに失敗しました。文字が途中で切れていないか確認してください。");
  }

  if (!parsed || typeof parsed !== "object" || typeof parsed.fullness !== "number") {
    throw new Error("ゴマちゃんのセーブデータではありません。");
  }

  return normalizeState(parsed, nowMs);
}

/**
 * Picks the stronger / more up-to-date save when comparing localStorage and IndexedDB mirrors.
 */
export function chooseBetterSave(localSave, idbSave) {
  if (!localSave && !idbSave) return null;
  if (!localSave) return idbSave;
  if (!idbSave) return localSave;

  const localUpdated = typeof localSave.lastUpdatedAt === "number" ? localSave.lastUpdatedAt : 0;
  const idbUpdated = typeof idbSave.lastUpdatedAt === "number" ? idbSave.lastUpdatedAt : 0;
  if (idbUpdated > localUpdated) return idbSave;
  if (localUpdated > idbUpdated) return localSave;

  const localAff = localSave.affection || 0;
  const idbAff = idbSave.affection || 0;
  return idbAff > localAff ? idbSave : localSave;
}

function openSaveDB() {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      resolve(null);
      return;
    }
    try {
      const req = indexedDB.open(IDB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) {
          db.createObjectStore(IDB_STORE);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    } catch (err) {
      reject(err);
    }
  });
}

export async function readFromIndexedDB() {
  try {
    const db = await openSaveDB();
    if (!db) return null;
    return await new Promise((resolve) => {
      const tx = db.transaction(IDB_STORE, "readonly");
      const req = tx.objectStore(IDB_STORE).get(IDB_KEY);
      req.onsuccess = () => {
        db.close();
        resolve(req.result || null);
      };
      req.onerror = () => {
        db.close();
        resolve(null);
      };
    });
  } catch (_) {
    return null;
  }
}

export async function writeToIndexedDB(state) {
  try {
    const db = await openSaveDB();
    if (!db) return false;
    return await new Promise((resolve) => {
      const tx = db.transaction(IDB_STORE, "readwrite");
      tx.objectStore(IDB_STORE).put(state, IDB_KEY);
      tx.oncomplete = () => {
        db.close();
        resolve(true);
      };
      tx.onerror = () => {
        db.close();
        resolve(false);
      };
    });
  } catch (_) {
    return false;
  }
}

export function readFromLocalStorage() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || typeof parsed.fullness !== "number") {
      return null;
    }
    return parsed;
  } catch (_) {
    return null;
  }
}

export function writeToLocalStorage(state) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    return true;
  } catch (_) {
    return false;
  }
}

export function saveStateDurable(state) {
  const okLocal = writeToLocalStorage(state);
  writeToIndexedDB(state);
  return okLocal;
}

/**
 * Requests browser persistent storage so Android/Chrome won't automatically evict data
 * under low disk space.
 */
export async function requestPersistentStorage() {
  if (typeof navigator === "undefined" || !navigator.storage) {
    return { supported: false, persisted: false };
  }
  try {
    let persisted = false;
    if (typeof navigator.storage.persisted === "function") {
      persisted = await navigator.storage.persisted();
    }
    if (!persisted && typeof navigator.storage.persist === "function") {
      persisted = await navigator.storage.persist();
    }
    return { supported: true, persisted: Boolean(persisted) };
  } catch (_) {
    return { supported: true, persisted: false };
  }
}
