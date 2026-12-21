// Bringt den Editor fuer jeden Tutorial-Screenshot in einen definierten Zustand.
// Wird nur von serve.py ausgeliefert, nicht von der App selbst.
// Jeder Schritt baut auf den vorherigen auf, weil shot-scraper pro Bild neu laedt.

const $ = (id) => document.getElementById(id);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function setValue(id, value, event = "input") {
  $(id).value = value;
  $(id).dispatchEvent(new Event(event));
}

function pickShape(shape) {
  const radio = document.querySelector(`input[name="text-shape"][value="${shape}"]`);
  radio.checked = true;
  radio.dispatchEvent(new Event("change"));
}

// Beispielmotiv direkt im Browser zeichnen, damit kein fremdes Bild noetig ist.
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
  return new File([blob], "sonnenuntergang.png", { type: "image/png" });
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
    addText("straight", "Sommerfest", { size: 46 });
  },
  curved: async () => {
    await upload();
    addText("straight", "Sommerfest", { size: 46 });
    addText("bottom", "2026", { size: 30 });
    addText("top", "MEIN ERSTER BUTTON", { size: 30 });
  },
  background: async () => {
    await upload();
    // Bild kleiner ziehen, damit die Hintergrundfarbe am Rand sichtbar wird.
    const img = window.buttonEditor.contentObjects()[0];
    window.buttonEditor.scaleAroundCenter(img, 0.62);
    setValue("bg-color", "#1b3b6f");
    addText("top", "MEIN ERSTER BUTTON", { size: 30 });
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

export async function step(name) {
  while (!window.buttonEditor) await sleep(20);
  await STEPS[name]();
  // Vorschau wird per requestAnimationFrame nachgezogen.
  await sleep(300);
  return name;
}
