import { ButtonEditor } from "./editor.js";
import { EXPORT_DPI, exportPixelSize, exportPng, previewDataUrl } from "./export.js";

const { FabricImage, IText } = window.fabric;

const $ = (id) => document.getElementById(id);

const { sizes, default: defaultKey } = await (await fetch("/api/sizes")).json();
const sizeByKey = Object.fromEntries(sizes.map((s) => [s.key, s]));

const editor = new ButtonEditor($("editor"), sizeByKey[$("size").value] ?? sizeByKey[defaultKey]);
window.buttonEditor = editor; // fuer Debugging und Browser-Tests

// --- Vorschau & Infos ------------------------------------------------------

let previewPending = false;
function schedulePreview() {
  if (previewPending) return;
  previewPending = true;
  requestAnimationFrame(() => {
    previewPending = false;
    $("preview").src = previewDataUrl(editor);
  });
}

function updateSizeInfo() {
  const s = editor.size;
  for (const el of document.querySelectorAll("[data-mm]")) {
    el.textContent = `${String(s[`${el.dataset.mm}_mm`]).replace(".", ",")} mm`;
  }
  $("preview-label").textContent = s.label;
  const px = exportPixelSize(s);
  $("export-info").textContent = `Export: ${px} x ${px} px, ${EXPORT_DPI} dpi`;
}

editor.onChange(schedulePreview);
editor.canvas.on("object:moving", schedulePreview);
editor.canvas.on("object:scaling", schedulePreview);
editor.canvas.on("object:rotating", schedulePreview);

// --- Groesse ---------------------------------------------------------------

$("size").addEventListener("change", (e) => {
  editor.setSize(sizeByKey[e.target.value]);
  updateSizeInfo();
});

// --- Bild ------------------------------------------------------------------

async function loadFile(file) {
  if (!file || !file.type.startsWith("image/")) return;
  // Blob-URL statt Server-Upload: das Bild verlaesst den Browser nie.
  const url = URL.createObjectURL(file);
  try {
    await editor.addImage(url);
  } finally {
    URL.revokeObjectURL(url);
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

$("fit-image").addEventListener("click", () => {
  const obj = editor.canvas.getActiveObject();
  const img = obj instanceof FabricImage ? obj : editor.contentObjects().findLast((o) => o instanceof FabricImage);
  if (img) editor.coverPaper(img);
});
$("rotate").addEventListener("click", () => editor.rotateActive(90));

// --- Text ------------------------------------------------------------------

const textStyle = () => ({
  fontFamily: $("font").value,
  fill: $("text-color").value,
  fontSize: Number($("text-size").value),
});

$("add-text").addEventListener("click", () => {
  const value = $("text-value").value.trim() || "Text";
  editor.addText(value, textStyle());
});

function activeText() {
  const obj = editor.canvas.getActiveObject();
  return obj instanceof IText ? obj : null;
}

// Aenderungen an den Textfeldern wirken direkt auf den ausgewaehlten Text.
function applyToActiveText(props) {
  const t = activeText();
  if (!t) return;
  t.set(props);
  t.setCoords();
  editor.canvas.requestRenderAll();
  editor.emitChange();
}

$("text-value").addEventListener("input", (e) => {
  if (e.target.value) applyToActiveText({ text: e.target.value });
});
$("font").addEventListener("change", (e) => applyToActiveText({ fontFamily: e.target.value }));
$("text-color").addEventListener("input", (e) => applyToActiveText({ fill: e.target.value }));
$("text-size").addEventListener("input", (e) => applyToActiveText({ fontSize: Number(e.target.value) }));

function syncTextControls() {
  const t = activeText();
  if (!t) return;
  $("text-value").value = t.text;
  $("font").value = t.fontFamily;
  $("text-color").value = t.fill;
  $("text-size").value = Math.round(t.fontSize);
}
editor.canvas.on("selection:created", syncTextControls);
editor.canvas.on("selection:updated", syncTextControls);
editor.canvas.on("text:changed", syncTextControls);

// --- Hintergrund -----------------------------------------------------------

$("bg-color").addEventListener("input", (e) => editor.setBackground(e.target.value));
$("bg-clear").addEventListener("click", () => editor.setBackground(""));

// --- Auswahl ---------------------------------------------------------------

$("forward").addEventListener("click", () => editor.moveActive(1));
$("backward").addEventListener("click", () => editor.moveActive(-1));
$("delete").addEventListener("click", () => editor.removeActive());

document.addEventListener("keydown", (e) => {
  if (e.key !== "Delete" && e.key !== "Backspace") return;
  const tag = document.activeElement?.tagName;
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
  if (activeText()?.isEditing) return;
  e.preventDefault();
  editor.removeActive();
});

// --- Leinwand & Export -----------------------------------------------------

$("guides").addEventListener("change", (e) => editor.setGuidesVisible(e.target.checked));
$("clear").addEventListener("click", () => {
  editor.clear();
  $("bg-color").value = "#ffffff";
});
$("download").addEventListener("click", () => exportPng(editor));

updateSizeInfo();
schedulePreview();
