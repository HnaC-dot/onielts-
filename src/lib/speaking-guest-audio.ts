"use client";

const DB_NAME = "onielts_guest_speaking_audio_v1";
const STORE_NAME = "recordings";
const MAX_AGE_MS = 24 * 60 * 60 * 1000;

export interface PendingGuestSpeakingAudio {
  key: string;
  blob: Blob;
  durationSeconds: number;
  fileName?: string;
  isUpload: boolean;
  savedAt: number;
}

function legacyAudioRecordKey(slug: string, questionNumber: number): string {
  return `${slug}::q${questionNumber}`;
}

export function buildOwnerSpeakingAudioKey(
  ownerId: string,
  slug: string,
  questionNumber: number
): string {
  const safeOwner = ownerId.trim() || "guest";
  return `${safeOwner}::${slug}::q${questionNumber}`;
}

function openAudioDb(): Promise<IDBDatabase | null> {
  if (typeof window === "undefined" || !("indexedDB" in window)) {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    try {
      const req = window.indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME, { keyPath: "key" });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

/**
 * Persists a pending Speaking audio blob durably in IndexedDB scoped by `ownerId`.
 * Survives page reloads and mobile Safari background tab eviction until explicitly
 * deleted after confirmed grading or user cancellation (MASTER-014 & MASTER-021).
 */
export async function savePendingSpeakingAudio(
  ownerId: string,
  slug: string,
  questionNumber: number,
  audio: Blob | File,
  durationSeconds: number
): Promise<boolean> {
  const db = await openAudioDb();
  if (!db) return false;
  const isUpload = typeof File !== "undefined" && audio instanceof File;
  const record: PendingGuestSpeakingAudio = {
    key: buildOwnerSpeakingAudioKey(ownerId, slug, questionNumber),
    blob: audio,
    durationSeconds,
    fileName: isUpload ? audio.name : undefined,
    isUpload,
    savedAt: Date.now(),
  };
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).put(record);
      tx.oncomplete = () => {
        db.close();
        resolve(true);
      };
      tx.onerror = () => {
        db.close();
        resolve(false);
      };
    } catch {
      db.close();
      resolve(false);
    }
  });
}

/**
 * Reads a pending Speaking audio blob for `(ownerId, slug, questionNumber)` WITHOUT deleting it.
 * If an authenticated user just signed in from a guest trial, migrates the guest recording
 * into the user's scoped key (never reading another authenticated user's key).
 */
export async function readPendingSpeakingAudio(
  ownerId: string,
  slug: string,
  questionNumber: number,
  options: { migrateGuest?: boolean } = {}
): Promise<PendingGuestSpeakingAudio | null> {
  const db = await openAudioDb();
  if (!db) return null;
  const ownerKey = buildOwnerSpeakingAudioKey(ownerId, slug, questionNumber);
  const guestKey = buildOwnerSpeakingAudioKey("guest", slug, questionNumber);
  const legacyKey = legacyAudioRecordKey(slug, questionNumber);
  const shouldMigrateGuest = Boolean(options.migrateGuest) && ownerId !== "guest";

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, "readwrite");
      const store = tx.objectStore(STORE_NAME);
      const getOwnerReq = store.get(ownerKey);

      const handleValidRecord = (
        rec: PendingGuestSpeakingAudio | undefined,
        sourceKey: string,
        promoteToOwner: boolean
      ): PendingGuestSpeakingAudio | null => {
        if (!rec) return null;
        if (Date.now() - rec.savedAt > MAX_AGE_MS || !(rec.blob?.size > 0)) {
          store.delete(sourceKey);
          return null;
        }
        if (promoteToOwner) {
          const promoted: PendingGuestSpeakingAudio = { ...rec, key: ownerKey };
          store.put(promoted);
          if (sourceKey !== ownerKey) store.delete(sourceKey);
          return promoted;
        }
        return rec;
      };

      getOwnerReq.onsuccess = () => {
        const own = handleValidRecord(
          getOwnerReq.result as PendingGuestSpeakingAudio | undefined,
          ownerKey,
          false
        );
        if (own) {
          resolve(own);
          return;
        }
        if (!shouldMigrateGuest) {
          resolve(null);
          return;
        }
        const getGuestReq = store.get(guestKey);
        getGuestReq.onsuccess = () => {
          const guest = handleValidRecord(
            getGuestReq.result as PendingGuestSpeakingAudio | undefined,
            guestKey,
            true
          );
          if (guest) {
            resolve(guest);
            return;
          }
          // One-time cleanup/migration of legacy unscoped guest record if present
          const getLegacyReq = store.get(legacyKey);
          getLegacyReq.onsuccess = () => {
            const legacy = handleValidRecord(
              getLegacyReq.result as PendingGuestSpeakingAudio | undefined,
              legacyKey,
              true
            );
            resolve(legacy);
          };
          getLegacyReq.onerror = () => resolve(null);
        };
        getGuestReq.onerror = () => resolve(null);
      };
      getOwnerReq.onerror = () => resolve(null);
      tx.oncomplete = () => db.close();
      tx.onerror = () => {
        db.close();
        resolve(null);
      };
    } catch {
      db.close();
      resolve(null);
    }
  });
}

export async function deletePendingSpeakingAudio(
  ownerId: string,
  slug: string,
  questionNumber: number,
  expectedSavedAt?: number
): Promise<void> {
  const db = await openAudioDb();
  if (!db) return;
  const key = buildOwnerSpeakingAudioKey(ownerId, slug, questionNumber);
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, "readwrite");
      const store = tx.objectStore(STORE_NAME);
      if (typeof expectedSavedAt === "number") {
        const getReq = store.get(key);
        getReq.onsuccess = () => {
          const existing = getReq.result as PendingGuestSpeakingAudio | undefined;
          if (!existing || existing.savedAt === expectedSavedAt) {
            store.delete(key);
          }
        };
      } else {
        store.delete(key);
      }
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    } catch {
      db.close();
      resolve();
    }
  });
}

/**
 * Lists all question numbers that currently have a non-expired pending Speaking
 * recording in IndexedDB for `(ownerId, slug)` so F5 reloads preserve pending badges
 * and leave guards across all parts/questions (POST-037).
 */
export async function listPendingSpeakingQuestionsForTest(
  ownerId: string,
  slug: string,
  nowMs = Date.now()
): Promise<number[]> {
  const db = await openAudioDb();
  if (!db) return [];
  const normalizedOwner = ownerId.trim() || "guest";
  const prefix = `${normalizedOwner}::${slug}::q`;
  const found = new Set<number>();
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, "readwrite");
      const store = tx.objectStore(STORE_NAME);
      const cursorReq = store.openCursor();
      cursorReq.onsuccess = () => {
        const cursor = cursorReq.result;
        if (!cursor) return;
        const key = typeof cursor.key === "string" ? cursor.key : "";
        if (key.startsWith(prefix)) {
          const val = cursor.value as PendingGuestSpeakingAudio | undefined;
          if (!val || typeof val.savedAt !== "number" || nowMs - val.savedAt > MAX_AGE_MS) {
            cursor.delete();
          } else {
            const qNum = Number.parseInt(key.slice(prefix.length), 10);
            if (Number.isInteger(qNum) && qNum > 0) found.add(qNum);
          }
        }
        cursor.continue();
      };
      tx.oncomplete = () => {
        db.close();
        resolve([...found].sort((a, b) => a - b));
      };
      tx.onerror = () => {
        db.close();
        resolve([]);
      };
    } catch {
      db.close();
      resolve([]);
    }
  });
}

export async function clearPendingSpeakingAudioForTest(
  ownerId: string,
  slug: string
): Promise<void> {
  const db = await openAudioDb();
  if (!db) return;
  const prefix = `${ownerId.trim() || "guest"}::${slug}::q`;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, "readwrite");
      const store = tx.objectStore(STORE_NAME);
      const cursorReq = store.openCursor();
      cursorReq.onsuccess = () => {
        const cursor = cursorReq.result;
        if (!cursor) return;
        if (typeof cursor.key === "string" && cursor.key.startsWith(prefix)) {
          cursor.delete();
        }
        cursor.continue();
      };
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    } catch {
      db.close();
      resolve();
    }
  });
}

/**
 * Purges any pending Speaking audio blobs older than 24 hours across IndexedDB (MASTER-099).
 */
export async function purgeExpiredSpeakingAudio(nowMs = Date.now()): Promise<number> {
  const db = await openAudioDb();
  if (!db) return 0;
  let removed = 0;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, "readwrite");
      const store = tx.objectStore(STORE_NAME);
      const cursorReq = store.openCursor();
      cursorReq.onsuccess = () => {
        const cursor = cursorReq.result;
        if (!cursor) return;
        const val = cursor.value as PendingGuestSpeakingAudio | undefined;
        if (!val || typeof val.savedAt !== "number" || nowMs - val.savedAt > MAX_AGE_MS) {
          cursor.delete();
          removed += 1;
        }
        cursor.continue();
      };
      tx.oncomplete = () => {
        db.close();
        resolve(removed);
      };
      tx.onerror = () => {
        db.close();
        resolve(removed);
      };
    } catch {
      db.close();
      resolve(removed);
    }
  });
}

/** Backwards-compatible wrapper saving under `"guest"` scope before login. */
export async function saveGuestSpeakingAudio(
  slug: string,
  questionNumber: number,
  audio: Blob | File,
  durationSeconds: number
): Promise<boolean> {
  return savePendingSpeakingAudio("guest", slug, questionNumber, audio, durationSeconds);
}

/**
 * Backwards-compatible wrapper that reads without destroying the recording on mount
 * (promotes guest recording into `ownerId` scope when provided).
 */
export async function consumeGuestSpeakingAudio(
  slug: string,
  questionNumber: number,
  ownerId = "guest"
): Promise<PendingGuestSpeakingAudio | null> {
  return readPendingSpeakingAudio(ownerId, slug, questionNumber, {
    migrateGuest: ownerId !== "guest",
  });
}
