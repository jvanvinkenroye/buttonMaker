// Puts the editor into a defined state for each guide screenshot.
// Served only by serve.py, never by the app itself.
// Each step rebuilds the previous ones, because shot-scraper reloads for every image.

const $ = (id) => document.getElementById(id);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Demo texts in the page language, so both guides show matching screenshots.
const TEXTS = {
  en: { title: "Summer party", arc: "MY FIRST BUTTON" },
  de: { title: "Sommerfest", arc: "MEIN ERSTER BUTTON" },
};
const text = TEXTS[document.documentElement.lang] ?? TEXTS.en;

function setValue(id, value, event = "input") {
  $(id).value = value;
  $(id).dispatchEvent(new Event(event));
}

function pickShape(shape) {
  const radio = document.querySelector(`input[name="text-shape"][value="${shape}"]`);
  radio.checked = true;
  radio.dispatchEvent(new Event("change"));
}

// Draw the demo image in the browser, so no third-party image is needed.
async function demoFile() {
  const c = document.createElement("canvas");
  c.width = 1600;
  c.height = 1100;
  const ctx = c.getContext("2d");
  const sky = ctx.createLinearGradient(0, 0, 0, 1100);
  sky.addColorStop(0, "#1b3b6f");
  sky.addColorStop(0.55, "#e9776b");
  sky.addColorStop(1, "#f6c667");
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, 1600, 1100);
  ctx.fillStyle = "#fff3c4";
  ctx.beginPath();
  ctx.arc(800, 640, 170, 0, Math.PI * 2);
  ctx.fill();
  const hills = [
    ["#3a2e5c", [0, 820, 300, 650, 620, 780, 980, 600, 1300, 760, 1600, 680]],
    ["#241c3d", [0, 900, 400, 760, 800, 880, 1200, 740, 1600, 860]],
  ];
  for (const [color, pts] of hills) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(0, 1100);
    for (let i = 0; i < pts.length; i += 2) ctx.lineTo(pts[i], pts[i + 1]);
    ctx.lineTo(1600, 1100);
    ctx.fill();
  }
  const blob = await new Promise((r) => c.toBlob(r, "image/png"));
  return new File([blob], "sunset.png", { type: "image/png" });
}

async function upload() {
  const dt = new DataTransfer();
  dt.items.add(await demoFile());
  $("upload").files = dt.files;
  $("upload").dispatchEvent(new Event("change"));
  while (!window.buttonEditor.contentObjects().length) await sleep(20);
}

function addText(shape, text, { size = 30, color = "#ffffff" } = {}) {
  window.buttonEditor.canvas.discardActiveObject();
  pickShape(shape);
  $("text-value").value = text;
  setValue("text-size", size);
  setValue("text-color", color);
  $("add-text").click();
}

function deselect() {
  const ed = window.buttonEditor;
  ed.canvas.discardActiveObject();
  ed.canvas.requestRenderAll();
}

const STEPS = {
  start: async () => {},
  upload: async () => {
    await upload();
  },
  text: async () => {
    await upload();
    addText("straight", text.title, { size: 46 });
  },
  curved: async () => {
    await upload();
    addText("straight", text.title, { size: 46 });
    addText("bottom", "2026", { size: 30 });
    addText("top", text.arc, { size: 30 });
  },
  background: async () => {
    await upload();
    // Shrink the image so the background colour shows at the edge.
    const img = window.buttonEditor.contentObjects()[0];
    window.buttonEditor.scaleAroundCenter(img, 0.62);
    setValue("bg-color", "#1b3b6f");
    addText("top", text.arc, { size: 30 });
    deselect();
  },
  size: async () => {
    await STEPS.curved();
    setValue("size", "50", "change");
    deselect();
  },
  final: async () => {
    await STEPS.curved();
    deselect();
    $("guides").checked = false;
    $("guides").dispatchEvent(new Event("change"));
  },
};

// shot-scraper keeps the browser storage between shots, so the editor may have
// restored the previous shot's design: start every shot from a blank 32 mm button.
function reset() {
  $("restored").hidden = true;
  if ($("size").value !== "32") setValue("size", "32", "change");
  window.buttonEditor.clear();
}

export async function step(name) {
  while (!document.documentElement.dataset.ready) await sleep(20);
  reset();
  await STEPS[name]();
  // The preview follows via requestAnimationFrame.
  await sleep(300);
  return name;
}
