// The design as plain data: small enough for undo snapshots and IndexedDB.
// Images appear only by id (see images.js); curved text by its spec, from which
// curved-text.js rebuilds the glyphs.

const { FabricImage, IText, Point } = window.fabric;

import { ButtonEditor } from "./editor.js";

export const DOCUMENT_VERSION = 1;

const round = (n) => Math.round(n * 1000) / 1000;

function transform(obj) {
  const c = obj.getCenterPoint();
  return {
    x: round(c.x),
    y: round(c.y),
    angle: round(obj.angle),
    scaleX: round(obj.scaleX),
    scaleY: round(obj.scaleY),
    flipX: obj.flipX,
    flipY: obj.flipY,
  };
}

function applyTransform(obj, t) {
  obj.set({
    angle: t.angle,
    scaleX: t.scaleX,
    scaleY: t.scaleY,
    flipX: t.flipX,
    flipY: t.flipY,
  });
  obj.setPositionByOrigin(new Point(t.x, t.y), "center", "center");
  obj.setCoords();
}

function serializeObject(obj) {
  if (ButtonEditor.isCurved(obj)) {
    return { type: "curved", spec: { ...obj.curvedText } };
  }
  if (obj instanceof FabricImage) {
    if (!obj.imageId) return null;
    const spec = { type: "image", imageId: obj.imageId, ...transform(obj) };
    if (obj.adjust) spec.adjust = { ...obj.adjust };
    return spec;
  }
  if (obj instanceof IText) {
    return {
      type: "text",
      text: obj.text,
      fontFamily: obj.fontFamily,
      fill: obj.fill,
      fontSize: obj.fontSize,
      outline: obj.outline ?? 0,
      outlineColor: obj.outlineColor ?? "#ffffff",
      ...transform(obj),
    };
  }
  return null;
}

export function serialize(editor) {
  return {
    v: DOCUMENT_VERSION,
    size: editor.size.key,
    background: editor.canvas.backgroundColor || "",
    objects: editor.contentObjects().map(serializeObject).filter(Boolean),
  };
}

export const imageIds = (doc) =>
  doc.objects.filter((o) => o.type === "image").map((o) => o.imageId);

async function buildObject(editor, spec, imageStore) {
  if (spec.type === "curved") return editor.createCurvedText(spec.spec);
  if (spec.type === "image") {
    const url = imageStore.url(spec.imageId);
    if (!url) return null; // image missing from storage: skip it, keep the rest
    const img = await editor.createImage(url, spec.imageId);
    applyTransform(img, spec);
    if (spec.adjust) editor.setImageAdjust(img, spec.adjust, false);
    return img;
  }
  if (spec.type === "text") {
    const text = editor.createText(spec.text, spec);
    applyTransform(text, spec);
    return text;
  }
  return null;
}

// Replaces the editor content with the document. sizeByKey maps size keys to sizes.
export async function restore(editor, doc, imageStore, sizeByKey) {
  if (doc?.v !== DOCUMENT_VERSION) return false;
  const size = sizeByKey[doc.size] ?? editor.size;
  // Build first, so the canvas never shows a half-restored state.
  editor.size = size;
  const objects = [];
  for (const spec of doc.objects) {
    const obj = await buildObject(editor, spec, imageStore);
    if (obj) objects.push(obj);
  }
  editor.replaceContent(objects, doc.background);
  return true;
}
