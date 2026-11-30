export type RecordCategory = "travel" | "holiday" | "idphoto";

export type RecordKind = "image" | "video";

export interface RecordItem {
  id: string;
  category: RecordCategory;
  kind: RecordKind;
  blob: Blob;
  caption: string;
  createdAt: number;
}

const DB_NAME = "zzz-records";
const STORE = "items";

const openDB = (): Promise<IDBDatabase> =>
  new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);

    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE)) {
        const store = db.createObjectStore(STORE, { keyPath: "id" });
        store.createIndex("category", "category");
        store.createIndex("createdAt", "createdAt");
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });

export const listRecords = async (): Promise<RecordItem[]> => {
  const db = await openDB();

  return new Promise((resolve, reject) => {
    const request = db.transaction(STORE, "readonly").objectStore(STORE).getAll();

    request.onsuccess = () => {
      const items = (request.result as RecordItem[]).sort(
        (a, b) => b.createdAt - a.createdAt
      );
      resolve(items);
    };
    request.onerror = () => reject(request.error);
  });
};

export const addRecord = async (record: RecordItem): Promise<void> => {
  const db = await openDB();

  await new Promise<void>((resolve, reject) => {
    const transaction = db.transaction(STORE, "readwrite");
    transaction.objectStore(STORE).put(record);
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error);
  });
};

export const deleteRecord = async (id: string): Promise<void> => {
  const db = await openDB();

  await new Promise<void>((resolve, reject) => {
    const transaction = db.transaction(STORE, "readwrite");
    transaction.objectStore(STORE).delete(id);
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error);
  });
};
