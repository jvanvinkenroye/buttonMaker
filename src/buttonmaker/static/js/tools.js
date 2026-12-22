import { CURVE_DEFAULTS } from "./curved-text.js";
import { ButtonEditor, CANVAS_PX } from "./editor.js";
import {
  EXPORT_DPI,
  exportPixelSize,
  exportPng,
  exportSheetPdf,
  previewDataUrl,
} from "./export.js";
import { sheetLayout } from "./sheet.js";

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
  $("sheet-info").textContent = `A4-Bogen: ${sheetLayout(s.paper_mm).length} Buttons`;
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

// Ausgewaehltes Bild, sonst das oberste: so wirken die Knoepfe auch ohne Auswahl.
function targetImage() {
  const obj = editor.canvas.getActiveObject();
  if (obj instanceof FabricImage) return obj;
  return editor.contentObjects().findLast((o) => o instanceof FabricImage) ?? null;
}

// Regler zeigt die Groesse relativ zu "Fuellen" (100 %).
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

// --- Text ------------------------------------------------------------------

const textStyle = () => ({
  fontFamily: $("font").value,
  fill: $("text-color").value,
  fontSize: Number($("text-size").value),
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
  const text = $("text-value").value.trim() || "Text";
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

// Aenderungen an den Textfeldern wirken direkt auf den ausgewaehlten Text.
function applyToActiveText(props) {
  const t = activeText();
  if (!t) return;
  if (ButtonEditor.isCurved(t)) {
    editor.updateCurvedText(t, props);
    return;
  }
  const { text, fontFamily, fill, fontSize } = props;
  const straight = Object.fromEntries(
    Object.entries({ text, fontFamily, fill, fontSize }).filter(([, v]) => v !== undefined),
  );
  if (!Object.keys(straight).length) return;
  t.set(straight);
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
$("curve-radius").addEventListener("input", (e) => applyToActiveText({ radiusPct: Number(e.target.value) }));
$("curve-offset").addEventListener("input", (e) => applyToActiveText({ offsetDeg: Number(e.target.value) }));
$("curve-spacing").addEventListener("input", (e) => applyToActiveText({ spacing: Number(e.target.value) }));

// Formwechsel wandelt den ausgewaehlten Text direkt um.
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
$("download-pdf").addEventListener("click", async (e) => {
  const button = e.currentTarget;
  button.disabled = true;
  try {
    await exportSheetPdf(editor);
  } finally {
    button.disabled = false;
  }
});

// --- Responsives Canvas ---------------------------------------------------

function fitCanvas() {
  const wrap = document.querySelector(".canvas-wrap");
  const available = $("stage").clientWidth - 32;
  const px = Math.max(240, Math.min(CANVAS_PX, available));
  wrap.style.width = wrap.style.height = `${px}px`;
  editor.fitTo(px);
}
new ResizeObserver(fitCanvas).observe($("stage"));

updateSizeInfo();
fitCanvas();
schedulePreview();
