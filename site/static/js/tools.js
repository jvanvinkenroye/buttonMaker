import { CURVE_DEFAULTS, outlineProps } from "./curved-text.js";
import { imageIds, restore, serialize } from "./document.js";
import { ButtonEditor, CANVAS_PX, NO_ADJUST } from "./editor.js";
import {
  EXPORT_DPI,
  exportPixelSize,
  exportPng,
  previewDataUrl,
} from "./export.js";
import { History } from "./history.js";
import { formatNumber, t } from "./i18n.js";
import { ImageStore, prepareImage } from "./images.js";
import { sheetLayout } from "./sheet.js";
import { SheetPanel } from "./sheet-panel.js";
import { DesignStorage } from "./storage.js";
import { printWarnings } from "./warnings.js";

const { FabricImage, IText } = window.fabric;

const $ = (id) => document.getElementById(id);

// Fabric measures glyphs when it creates text; with a font still loading, widths and
// curved-text spacing would be computed with the fallback font.
async function loadFonts() {
  const families = [...$("font").options].map((o) => o.value);
  await Promise.all(
    families.map((f) => document.fonts.load(`40px ${f}`).catch(() => [])),
  );
}

// The size table is embedded in the page (no server API on a static host).
const { sizes, default: defaultKey } = JSON.parse($("sizes").textContent);
await loadFonts();
const sizeByKey = Object.fromEntries(sizes.map((s) => [s.key, s]));

const editor = new ButtonEditor($("editor"), sizeByKey[$("size").value] ?? sizeByKey[defaultKey]);
window.buttonEditor = editor; // for debugging and browser tests
// Set up once browser storage is open (below); size info falls back until then.
let sheetPanel = null;

// --- Preview and info ------------------------------------------------------

let previewPending = false;
function schedulePreview() {
  if (previewPending) return;
  previewPending = true;
  requestAnimationFrame(() => {
    previewPending = false;
    $("preview").src = previewDataUrl(editor);
    showWarnings();
  });
}

function showWarnings() {
  const items = printWarnings(editor).map(({ key, params }) => {
    const li = document.createElement("li");
    li.textContent = t(key, params);
    li.dataset.warning = key;
    return li;
  });
  $("warnings").replaceChildren(...items);
}

function updateSizeInfo() {
  const s = editor.size;
  for (const el of document.querySelectorAll("[data-mm]")) {
    el.textContent = `${formatNumber(s[`${el.dataset.mm}_mm`])} mm`;
  }
  $("preview-label").textContent = t("size_label", { mm: s.key });
  const px = exportPixelSize(s);
  $("export-info").textContent = t("export_info", { px, dpi: EXPORT_DPI });
  $("sheet-info").textContent =
    sheetPanel?.info() ?? t("sheet_info", { n: sheetLayout(s.paper_mm).length });
  sheetPanel?.syncDefaultQty();
}

editor.onChange(schedulePreview);
editor.canvas.on("object:moving", schedulePreview);
editor.canvas.on("object:scaling", schedulePreview);
editor.canvas.on("object:rotating", schedulePreview);

// --- Size ------------------------------------------------------------------

$("size").addEventListener("change", (e) => {
  editor.setSize(sizeByKey[e.target.value]);
  updateSizeInfo();
});

// --- Image -----------------------------------------------------------------

const images = new ImageStore();

async function loadFile(file) {
  if (!file) return;
  $("image-error").hidden = true;
  try {
    if (!file.type.startsWith("image/")) throw new Error(`Not an image: ${file.type}`);
    // Blob URL instead of an upload: the image never leaves the browser.
    const id = images.add(await prepareImage(file));
    await editor.addImage(images.url(id), id);
  } catch (err) {
    // Also formats the browser cannot decode, e.g. SVG files or HEIC outside Safari.
    console.warn("Could not load the image", err);
    $("image-error").textContent = t("image_error");
    $("image-error").hidden = false;
  }
}

$("upload").addEventListener("change", (e) => {
  loadFile(e.target.files[0]);
  e.target.value = "";
});

const dropTargets = [$("dropzone"), $("stage")];
for (const target of dropTargets) {
  target.addEventListener("dragover", (e) => {
    e.preventDefault();
    target.classList.add("dragging");
  });
  target.addEventListener("dragleave", () => target.classList.remove("dragging"));
  target.addEventListener("drop", (e) => {
    e.preventDefault();
    target.classList.remove("dragging");
    loadFile(e.dataTransfer.files[0]);
  });
}

// Selected image, otherwise the topmost one, so the buttons work without a selection.
function targetImage() {
  const obj = editor.canvas.getActiveObject();
  if (obj instanceof FabricImage) return obj;
  return editor.contentObjects().findLast((o) => o instanceof FabricImage) ?? null;
}

// The slider shows the size relative to "Fill" (100 %).
function syncImageScale() {
  const img = targetImage();
  const slider = $("image-scale");
  slider.disabled = !img;
  if (!img) return;
  const pct = Math.round((img.scaleX / editor.coverScale(img)) * 100);
  slider.value = String(pct);
  $("image-scale-value").textContent = `${pct} %`;
}

$("fit-image").addEventListener("click", () => {
  const img = targetImage();
  if (img) editor.coverPaper(img);
});
$("contain-image").addEventListener("click", () => {
  const img = targetImage();
  if (img) editor.containMotif(img);
});
$("image-scale").addEventListener("input", (e) => {
  const img = targetImage();
  if (!img) return;
  editor.setImageScale(img, (editor.coverScale(img) * Number(e.target.value)) / 100);
});
editor.onChange(syncImageScale);
editor.canvas.on("object:scaling", syncImageScale);
editor.canvas.on("selection:created", syncImageScale);
editor.canvas.on("selection:updated", syncImageScale);
$("rotate").addEventListener("click", () => editor.rotateActive(90));

function syncAdjust() {
  const img = targetImage();
  $("adjust").disabled = !img;
  const adjust = img ? ButtonEditor.adjustOf(img) : NO_ADJUST;
  $("grayscale").checked = adjust.grayscale;
  for (const key of ["brightness", "contrast"]) {
    $(key).value = String(adjust[key]);
    $(`${key}-value`).textContent = String(adjust[key]);
  }
}

function adjustImage(patch) {
  const img = targetImage();
  if (img) editor.setImageAdjust(img, patch);
}
$("grayscale").addEventListener("change", (e) => adjustImage({ grayscale: e.target.checked }));
for (const key of ["brightness", "contrast"]) {
  $(key).addEventListener("input", (e) => {
    $(`${key}-value`).textContent = e.target.value;
    adjustImage({ [key]: Number(e.target.value) });
  });
}
$("reset-adjust").addEventListener("click", () => adjustImage({ ...NO_ADJUST }));
editor.onChange(syncAdjust);
editor.canvas.on("selection:created", syncAdjust);
editor.canvas.on("selection:updated", syncAdjust);

// --- Text ------------------------------------------------------------------

const textStyle = () => ({
  fontFamily: $("font").value,
  fill: $("text-color").value,
  fontSize: Number($("text-size").value),
  outline: Number($("text-outline").value),
  outlineColor: $("outline-color").value,
});

const selectedShape = () => document.querySelector('input[name="text-shape"]:checked').value;

const curveSettings = () => ({
  side: selectedShape(),
  radiusPct: Number($("curve-radius").value),
  offsetDeg: Number($("curve-offset").value),
  spacing: Number($("curve-spacing").value),
});

function showCurveControls() {
  $("curve-controls").hidden = selectedShape() === "straight";
}

$("add-text").addEventListener("click", () => {
  const text = $("text-value").value.trim() || t("default_text");
  if (selectedShape() === "straight") {
    editor.addText(text, textStyle());
  } else {
    editor.addCurvedText({ ...CURVE_DEFAULTS, text, ...textStyle(), ...curveSettings() });
  }
});

function activeText() {
  const obj = editor.canvas.getActiveObject();
  return obj instanceof IText || ButtonEditor.isCurved(obj) ? obj : null;
}

// Changes in the text controls apply directly to the selected text.
function applyToActiveText(props) {
  const t = activeText();
  if (!t) return;
  if (ButtonEditor.isCurved(t)) {
    editor.updateCurvedText(t, props);
    return;
  }
  const { text, fontFamily, fill, fontSize, outline, outlineColor } = props;
  const straight = Object.fromEntries(
    Object.entries({ text, fontFamily, fill, fontSize, outline, outlineColor }).filter(
      ([, v]) => v !== undefined,
    ),
  );
  if (!Object.keys(straight).length) return;
  t.set(straight);
  // The outline width follows the font size.
  t.set(outlineProps(t));
  t.setCoords();
  editor.canvas.requestRenderAll();
  editor.emitChange();
}

$("text-value").addEventListener("input", (e) => {
  if (e.target.value.trim()) applyToActiveText({ text: e.target.value });
});
$("font").addEventListener("change", (e) => applyToActiveText({ fontFamily: e.target.value }));
$("text-color").addEventListener("input", (e) => applyToActiveText({ fill: e.target.value }));
$("text-size").addEventListener("input", (e) => applyToActiveText({ fontSize: Number(e.target.value) }));
$("text-outline").addEventListener("input", (e) => applyToActiveText({ outline: Number(e.target.value) }));
$("outline-color").addEventListener("input", (e) => {
  // Picking a colour while the outline is off switches it on.
  if (!Number($("text-outline").value)) $("text-outline").value = 8;
  applyToActiveText({ outlineColor: e.target.value, outline: Number($("text-outline").value) });
});
$("curve-radius").addEventListener("input", (e) => applyToActiveText({ radiusPct: Number(e.target.value) }));
$("curve-offset").addEventListener("input", (e) => applyToActiveText({ offsetDeg: Number(e.target.value) }));
$("curve-spacing").addEventListener("input", (e) => applyToActiveText({ spacing: Number(e.target.value) }));

// Switching the shape converts the selected text right away.
for (const radio of document.querySelectorAll('input[name="text-shape"]')) {
  radio.addEventListener("change", () => {
    showCurveControls();
    const t = activeText();
    if (!t) return;
    const shape = selectedShape();
    if (shape === "straight") {
      editor.convertText(t, null);
    } else if (ButtonEditor.isCurved(t)) {
      editor.updateCurvedText(t, { side: shape });
    } else {
      editor.convertText(t, curveSettings());
    }
  });
}

function syncTextControls() {
  const t = activeText();
  if (!t) return;
  const curved = t.curvedText;
  const props = curved ?? t;
  $("text-value").value = props.text;
  $("font").value = props.fontFamily;
  $("text-color").value = props.fill;
  $("text-size").value = Math.round(props.fontSize);
  $("text-outline").value = props.outline ?? 0;
  $("outline-color").value = props.outlineColor ?? "#ffffff";
  const shape = curved ? curved.side : "straight";
  document.querySelector(`input[name="text-shape"][value="${shape}"]`).checked = true;
  if (curved) {
    $("curve-radius").value = curved.radiusPct;
    $("curve-offset").value = curved.offsetDeg;
    $("curve-spacing").value = curved.spacing;
  }
  showCurveControls();
}
editor.canvas.on("selection:created", syncTextControls);
editor.canvas.on("selection:updated", syncTextControls);
editor.canvas.on("text:changed", syncTextControls);
editor.onChange(() => {
  const curved = activeText()?.curvedText;
  if (curved) $("curve-offset").value = curved.offsetDeg;
});

// --- Background ------------------------------------------------------------

$("bg-color").addEventListener("input", (e) => editor.setBackground(e.target.value));
$("bg-clear").addEventListener("click", () => editor.setBackground(""));

// --- Selection -------------------------------------------------------------

$("forward").addEventListener("click", () => editor.moveActive(1));
$("backward").addEventListener("click", () => editor.moveActive(-1));
$("delete").addEventListener("click", () => editor.removeActive());

// Fields where typing, Delete and Ctrl+Z belong to the field itself. Sliders, colour
// pickers and checkboxes keep the focus after use but must not swallow the shortcuts.
function isTyping() {
  const el = document.activeElement;
  return (
    el?.tagName === "TEXTAREA" ||
    (el?.tagName === "INPUT" && ["text", "number"].includes(el.type)) ||
    Boolean(activeText()?.isEditing)
  );
}

document.addEventListener("keydown", (e) => {
  if (e.key !== "Delete" && e.key !== "Backspace") return;
  if (isTyping()) return;
  e.preventDefault();
  editor.removeActive();
});

// --- Canvas and export -----------------------------------------------------

$("guides").addEventListener("change", (e) => editor.setGuidesVisible(e.target.checked));
$("clear").addEventListener("click", () => editor.clear());
$("download").addEventListener("click", () => exportPng(editor));
$("download-pdf").addEventListener("click", async (e) => {
  const button = e.currentTarget;
  button.disabled = true;
  try {
    await sheetPanel.exportPdf();
  } finally {
    button.disabled = false;
  }
});

// --- Responsive canvas -----------------------------------------------------

const desktop = window.matchMedia("(min-width: 1101px)");
// Height of everything in the stage except the canvas: padding, gaps, toggle, legend.
function belowCanvas() {
  const stage = $("stage");
  const style = getComputedStyle(stage);
  let h = parseFloat(style.paddingTop) + parseFloat(style.paddingBottom);
  const items = [...stage.children].filter((el) => !el.classList.contains("canvas-wrap"));
  for (const el of items) h += el.offsetHeight + parseFloat(style.rowGap || 0);
  return h;
}

function fitCanvas() {
  const wrap = document.querySelector(".canvas-wrap");
  const stage = $("stage");
  let available = stage.clientWidth - 32;
  // On desktop the stage has the window's height: leave room for guides and legend.
  if (desktop.matches) available = Math.min(available, stage.clientHeight - belowCanvas());
  const px = Math.max(240, Math.min(CANVAS_PX, available));
  wrap.style.width = wrap.style.height = `${px}px`;
  editor.fitTo(px);
}
new ResizeObserver(fitCanvas).observe($("stage"));

// --- Document state: undo/redo and autosave --------------------------------

const history = new History(50);
const storage = await DesignStorage.open();
let applying = false;

// Controls that mirror document state rather than the selection.
function syncDocumentControls() {
  $("size").value = editor.size.key;
  const bg = editor.canvas.backgroundColor;
  if (bg) $("bg-color").value = bg;
  updateSizeInfo();
  $("undo").disabled = !history.canUndo;
  $("redo").disabled = !history.canRedo;
}

let saveTimer = 0;
let pendingSave = null;
function saveNow() {
  clearTimeout(saveTimer);
  const doc = pendingSave;
  pendingSave = null;
  if (!doc) return Promise.resolve();
  return storage.save(JSON.stringify(doc), imageIds(doc), images).catch((err) => {
    console.warn("Could not save the design in this browser", err);
  });
}
function scheduleSave(doc) {
  if (!storage) return;
  pendingSave = doc;
  clearTimeout(saveTimer);
  saveTimer = setTimeout(saveNow, 400);
}
// Leaving the page (or switching apps on a phone) must not drop the last change.
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState !== "hidden") return;
  flushRecord();
  saveNow();
});

// Fabric fires several events per user action (and one per slider step); recording
// after a short pause gives one undo step per action.
let recordTimer = 0;
function record() {
  clearTimeout(recordTimer);
  recordTimer = setTimeout(flushRecord, 250);
}
// Records a change that is still waiting for the pause; does nothing otherwise.
function flushRecord() {
  if (!recordTimer) return;
  clearTimeout(recordTimer);
  recordTimer = 0;
  const doc = serialize(editor);
  history.push(JSON.stringify(doc));
  scheduleSave(doc);
  syncDocumentControls();
}
editor.onChange(() => {
  if (!applying) record();
});

async function applySnapshot(snapshot) {
  if (!snapshot) return;
  applying = true;
  try {
    await restore(editor, JSON.parse(snapshot), images, sizeByKey);
  } finally {
    applying = false;
  }
  scheduleSave(JSON.parse(snapshot));
  syncDocumentControls();
}

// A change made just before must be in the history first, or it would be lost.
const undo = () => {
  flushRecord();
  return applySnapshot(history.undo());
};
const redo = () => {
  flushRecord();
  return applySnapshot(history.redo());
};
$("undo").addEventListener("click", undo);
$("redo").addEventListener("click", redo);

document.addEventListener("keydown", (e) => {
  if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
  const key = e.key.toLowerCase();
  const isUndo = key === "z" && !e.shiftKey;
  const isRedo = (key === "z" && e.shiftKey) || (key === "y" && !e.shiftKey);
  if (!isUndo && !isRedo) return;
  // Text fields and text being edited on the canvas keep their own undo.
  if (isTyping()) return;
  e.preventDefault();
  if (isUndo) undo();
  else redo();
});

async function restoreSaved() {
  const saved = await storage?.load().catch(() => null);
  if (!saved) return;
  for (const [id, blob] of saved.images) images.add(blob, id);
  const doc = JSON.parse(saved.snapshot);
  applying = true;
  try {
    await restore(editor, doc, images, sizeByKey);
  } finally {
    applying = false;
  }
  // Size and background alone come back silently.
  if (!doc.objects.length) return;
  const notice = $("restored");
  notice.textContent = t("restored");
  notice.hidden = false;
  setTimeout(() => (notice.hidden = true), 6000);
}

sheetPanel = new SheetPanel(editor, storage, sizeByKey);
await sheetPanel.load();
await restoreSaved();
history.push(JSON.stringify(serialize(editor)));
syncDocumentControls();
fitCanvas();
schedulePreview();
// Startup (including a restore) is done; browser tests wait for this.
document.documentElement.dataset.ready = "true";
