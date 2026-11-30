// Storage for mock mode (WXT_BACKEND_MODE=mock): stands in for the backend's
// DynamoDB profile and S3 resume files, inside this browser only.
// IndexedDB survives reloads and is shared by the app's tabs (resume preview opens
// a new tab). Falls back to memory where IndexedDB is unavailable.

const DB_NAME = 'matchob-mock-backend';
const STORE = 'kv';

let dbPromise: Promise<IDBDatabase | null> | null = null;
const memory = new Map<string, unknown>();

function openDb(): Promise<IDBDatabase | null> {
  dbPromise ??= new Promise((resolve) => {
    try {
      const request = indexedDB.open(DB_NAME, 1);
      request.onupgradeneeded = () => request.result.createObjectStore(STORE);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => resolve(null);
      request.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
  return dbPromise;
}

function run<T>(mode: IDBTransactionMode, fn: (store: IDBObjectStore) => IDBRequest): Promise<T> {
  return openDb().then((db) => {
    if (!db) throw new Error('no-idb');
    return new Promise<T>((resolve, reject) => {
      const tx = db.transaction(STORE, mode);
      const request = fn(tx.objectStore(STORE));
      tx.oncomplete = () => resolve(request.result as T);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  });
}

export async function mockGet<T>(key: string): Promise<T | null> {
  try { return ((await run<T | undefined>('readonly', (s) => s.get(key))) ?? null); } catch { return (memory.get(key) as T | undefined) ?? null; }
}

export async function mockSet(key: string, value: unknown): Promise<void> {
  try { await run('readwrite', (s) => s.put(value, key)); } catch { memory.set(key, value); }
}

export async function mockDelete(key: string): Promise<void> {
  memory.delete(key);
  try { await run('readwrite', (s) => s.delete(key)); } catch { /* nothing stored */ }
}

/** Removes everything (used when the mock profile is deleted). */
export async function mockClear(): Promise<void> {
  memory.clear();
  try { await run('readwrite', (s) => s.clear()); } catch { /* nothing stored */ }
}

/** Mirrors the backend's not-found error text so callers handle both the same way. */
export class MockNotFound extends Error {
  constructor(message = 'Profile not found') { super(message); }
}
