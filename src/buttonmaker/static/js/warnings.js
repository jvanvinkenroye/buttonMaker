// Print checks shown under the preview: low image resolution, text outside the safe zone.

const { FabricImage } = window.fabric;

import { ButtonEditor, CANVAS_PX } from "./editor.js";

export const MIN_DPI = 150;
const CENTER = CANVAS_PX / 2;

// Image pixels per printed inch: the canvas maps pxPerMm canvas px to one mm, and an
// image at scale s shows 1/s of its own pixels per canvas px.
export function imageDpi(editor, img) {
  return (25.4 * editor.pxPerMm) / Math.abs(img.scaleX);
}

function textOutsideSafeZone(editor, obj) {
  if (ButtonEditor.isCurved(obj)) return obj.curvedText.radiusPct > 100;
  // The glyph box corners are a conservative check: round letters rarely reach them,
  // but anything past the safe circle risks running over the button edge.
  const limit = editor.radiusPx("safe") + 0.5;
  return obj.getCoords().some((p) => Math.hypot(p.x - CENTER, p.y - CENTER) > limit);
}

// Returns [{ key, params }] for i18n.t().
export function printWarnings(editor) {
  const warnings = [];
  const images = editor.contentObjects().filter((o) => o instanceof FabricImage);
  const lowest = Math.min(...images.map((img) => imageDpi(editor, img)));
  if (lowest < MIN_DPI) {
    warnings.push({ key: "warn_low_dpi", params: { dpi: Math.round(lowest), min: MIN_DPI } });
  }
  const texts = editor.contentObjects().filter((o) => o.type === "i-text" || ButtonEditor.isCurved(o));
  if (texts.some((o) => textOutsideSafeZone(editor, o))) {
    warnings.push({ key: "warn_text_outside", params: {} });
  }
  return warnings;
}
