/**
 * MandapamPro Offline Cash & Gift Entry Store (IndexedDB — Section 25)
 * Stores operator-confirmed cash & gift entries when internet is unavailable,
 * assigns unique clientEntryId for server-side idempotency, and automatically
 * syncs when connectivity returns. NEVER marks online UPI verified offline!
 */

const DB_NAME = 'mandapampro_offline_db';
const DB_VERSION = 1;
const STORE_NAME = 'pending_contributions';

function openOfflineDb() {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      return reject(new Error('IndexedDB not supported'));
    }
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = (event) => {
      const db = event.target.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        const store = db.createObjectStore(STORE_NAME, { keyPath: 'clientEntryId' });
        store.createIndex('organizationId', 'organizationId', { unique: false });
        store.createIndex('eventId', 'eventId', { unique: false });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export function generateClientEntryId() {
  return `OFF-${Date.now()}-${Math.random().toString(36).slice(2, 10).toUpperCase()}`;
}

export async function queueOfflineContribution(entry) {
  const db = await openOfflineDb();
  const record = {
    ...entry,
    clientEntryId: entry.clientEntryId || generateClientEntryId(),
    queuedAt: new Date().toISOString(),
    source: 'offline_sync',
  };
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).put(record);
    tx.oncomplete = () => resolve(record);
    tx.onerror = () => reject(tx.error);
  });
}

export async function listOfflineContributions(organizationId = null) {
  const db = await openOfflineDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const req = tx.objectStore(STORE_NAME).getAll();
    req.onsuccess = () => {
      const all = req.result || [];
      resolve(organizationId ? all.filter((x) => x.organizationId === organizationId) : all);
    };
    req.onerror = () => reject(req.error);
  });
}

export async function removeOfflineContribution(clientEntryId) {
  const db = await openOfflineDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).delete(clientEntryId);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function clearOfflineQueue() {
  const db = await openOfflineDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).clear();
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}
