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

function audioRecordKey(slug: string, questionNumber: number): string {
  return `${slug}::q${questionNumber}`;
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

export async function saveGuestSpeakingAudio(
  slug: string,
  questionNumber: number,
  audio: Blob | File,
  durationSeconds: number
): Promise<boolean> {
  const db = await openAudioDb();
  if (!db) return false;
  const isUpload = typeof File !== "undefined" && audio instanceof File;
  const record: PendingGuestSpeakingAudio = {
    key: audioRecordKey(slug, questionNumber),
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

export async function consumeGuestSpeakingAudio(
  slug: string,
  questionNumber: number
): Promise<PendingGuestSpeakingAudio | null> {
  const db = await openAudioDb();
  if (!db) return null;
  const key = audioRecordKey(slug, questionNumber);
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, "readwrite");
      const store = tx.objectStore(STORE_NAME);
      const getReq = store.get(key);
      getReq.onsuccess = () => {
        const result = getReq.result as PendingGuestSpeakingAudio | undefined;
        if (result) {
          store.delete(key);
        }
        if (result && Date.now() - result.savedAt <= MAX_AGE_MS && result.blob?.size > 0) {
          resolve(result);
        } else {
          resolve(null);
        }
      };
      getReq.onerror = () => resolve(null);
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
