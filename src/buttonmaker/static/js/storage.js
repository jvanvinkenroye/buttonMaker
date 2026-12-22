// Keeps the last design in this browser (IndexedDB). Nothing is sent to the server.

const DB_NAME = "buttonmaker";
// Version 2 added the "sheet" store for the A4 sheet list.
const DB_VERSION = 2;
const DOC_KEY = "current";

function request(req) {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function done(tx) {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

export class DesignStorage {
  static async open() {
    if (!("indexedDB" in window)) return null;
    try {
      const open = indexedDB.open(DB_NAME, DB_VERSION);
      open.onupgradeneeded = () => {
        const db = open.result;
        for (const name of ["docs", "images", "sheet"]) {
          if (!db.objectStoreNames.contains(name)) db.createObjectStore(name);
        }
      };
      return new DesignStorage(await request(open));
    } catch {
      // Private browsing modes may refuse IndexedDB; the editor works without it.
      return null;
    }
  }

  constructor(db) {
    this.db = db;
  }

  // Returns { snapshot, images: Map(id -> Blob) } or null.
  async load() {
    const tx = this.db.transaction(["docs", "images"]);
    const snapshot = await request(tx.objectStore("docs").get(DOC_KEY));
    if (!snapshot) return null;
    const store = tx.objectStore("images");
    const keys = await request(store.getAllKeys());
    const blobs = await request(store.getAll());
    return { snapshot, images: new Map(keys.map((k, i) => [k, blobs[i]])) };
  }

  // Sheet list: [{ id, size, qty, png: Blob, thumb: data URL }].
  async loadSheet() {
    const tx = this.db.transaction("sheet");
    return (await request(tx.objectStore("sheet").get("entries"))) ?? [];
  }

  async saveSheet(entries) {
    const tx = this.db.transaction("sheet", "readwrite");
    tx.objectStore("sheet").put(entries, "entries");
    await done(tx);
  }

  // Saves the snapshot and exactly the images it references.
  async save(snapshot, imageIds, imageStore) {
    const tx = this.db.transaction(["docs", "images"], "readwrite");
    const images = tx.objectStore("images");
    const stored = new Set(await request(images.getAllKeys()));
    for (const id of imageIds) {
      if (!stored.has(id) && imageStore.has(id)) images.put(imageStore.blob(id), id);
    }
    for (const id of stored) {
      if (!imageIds.includes(id)) images.delete(id);
    }
    tx.objectStore("docs").put(snapshot, DOC_KEY);
    await done(tx);
  }
}
