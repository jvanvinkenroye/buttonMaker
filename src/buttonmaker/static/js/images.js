// Image blobs by id. Documents, undo snapshots and the browser storage refer to images
// by id only, so the (possibly large) image data exists once per image.

// Longest edge after import. A 59 mm button needs 824 px at 300 dpi, so this still
// allows zooming in about 3.5x at full print resolution.
export const MAX_IMAGE_EDGE = 3000;

export class ImageStore {
  constructor() {
    this.entries = new Map();
  }

  add(blob, id = crypto.randomUUID()) {
    if (!this.entries.has(id)) {
      this.entries.set(id, { blob, url: URL.createObjectURL(blob) });
    }
    return id;
  }

  has(id) {
    return this.entries.has(id);
  }

  blob(id) {
    return this.entries.get(id)?.blob;
  }

  url(id) {
    return this.entries.get(id)?.url;
  }
}

// Scales photos down to MAX_IMAGE_EDGE; smaller images are kept untouched.
export async function prepareImage(file) {
  const bitmap = await createImageBitmap(file);
  const longest = Math.max(bitmap.width, bitmap.height);
  if (longest <= MAX_IMAGE_EDGE) {
    bitmap.close();
    return file;
  }
  const factor = MAX_IMAGE_EDGE / longest;
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * factor);
  canvas.height = Math.round(bitmap.height * factor);
  const ctx = canvas.getContext("2d");
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  // JPEG keeps photos small; formats that may carry transparency stay PNG.
  const type = file.type === "image/jpeg" ? "image/jpeg" : "image/png";
  return new Promise((resolve) => canvas.toBlob(resolve, type, 0.92));
}
