// Fabric.js wird als UMD-Bundle geladen und haengt am globalen Objekt.
const { Canvas, Circle, FabricImage, IText, Point } = window.fabric;

// Feste Pixelgroesse der Arbeitsflaeche; die echte Groesse in mm entsteht erst beim Export.
export const CANVAS_PX = 520;
const CENTER = CANVAS_PX / 2;

const GUIDE_STYLES = {
  paper: { stroke: "#9aa3ad", strokeDashArray: [4, 4] },
  outer: { stroke: "#1d232b", strokeDashArray: null },
  motif: { stroke: "#d2453c", strokeDashArray: [6, 4] },
  safe: { stroke: "#2f7ad1", strokeDashArray: [2, 4] },
};

export class ButtonEditor {
  constructor(canvasEl, size) {
    this.size = size;
    this.guidesVisible = true;
    this.guides = [];
    this.listeners = new Set();

    this.canvas = new Canvas(canvasEl, {
      width: CANVAS_PX,
      height: CANVAS_PX,
      preserveObjectStacking: true,
      backgroundColor: "#ffffff",
    });
    // Alles ausserhalb der Papiereinlage wird abgeschnitten - in der Ansicht und im Export.
    this.canvas.clipPath = new Circle({
      radius: CENTER,
      left: CENTER,
      top: CENTER,
      originX: "center",
      originY: "center",
    });

    this.buildGuides();
    this.bindCanvasEvents();
  }

  get pxPerMm() {
    return CANVAS_PX / this.size.paper_mm;
  }

  radiusPx(ring) {
    return (this.size[`${ring}_mm`] * this.pxPerMm) / 2;
  }

  contentObjects() {
    return this.canvas.getObjects().filter((o) => !o.isGuide);
  }

  onChange(fn) {
    this.listeners.add(fn);
  }

  emitChange() {
    for (const fn of this.listeners) fn(this);
  }

  // Hilfslinien liegen als normale Objekte ganz oben, sind aber nicht anfassbar
  // und werden beim Export herausgefiltert.
  buildGuides() {
    for (const g of this.guides) this.canvas.remove(g);
    this.guides = Object.entries(GUIDE_STYLES).map(([ring, style]) => {
      // Der Papierring sitzt exakt auf der Clip-Kante; leicht einruecken, damit er sichtbar bleibt.
      const inset = ring === "paper" ? 1 : 0;
      return new Circle({
        ...style,
        radius: this.radiusPx(ring) - inset,
        left: CENTER,
        top: CENTER,
        originX: "center",
        originY: "center",
        fill: "",
        strokeWidth: 1.5,
        selectable: false,
        evented: false,
        objectCaching: false,
        visible: this.guidesVisible,
        isGuide: true,
      });
    });
    this.canvas.add(...this.guides);
    this.keepGuidesOnTop();
  }

  keepGuidesOnTop() {
    for (const g of this.guides) this.canvas.bringObjectToFront(g);
    this.canvas.requestRenderAll();
  }

  bindCanvasEvents() {
    const changed = () => this.emitChange();
    this.canvas.on("object:modified", changed);
    this.canvas.on("text:changed", changed);
    this.canvas.on("object:added", (e) => {
      if (!e.target?.isGuide) this.keepGuidesOnTop();
      changed();
    });
    this.canvas.on("object:removed", changed);

    // Mausrad zoomt das ausgewaehlte Objekt um seinen Mittelpunkt, nicht die Ansicht.
    this.canvas.on("mouse:wheel", (opt) => {
      const obj = this.canvas.getActiveObject();
      if (!obj) return;
      opt.e.preventDefault();
      const factor = Math.exp(-opt.e.deltaY / 500);
      this.scaleAroundCenter(obj, factor);
      this.emitChange();
    });
  }

  scaleAroundCenter(obj, factor) {
    const center = obj.getCenterPoint();
    obj.set({ scaleX: obj.scaleX * factor, scaleY: obj.scaleY * factor });
    obj.setPositionByOrigin(center, "center", "center");
    obj.setCoords();
    this.canvas.requestRenderAll();
  }

  setSize(newSize) {
    const old = this.size;
    // Inhalte so mitskalieren, dass sie relativ zum Motivkreis gleich gross bleiben.
    const factor =
      newSize.motif_mm / newSize.paper_mm / (old.motif_mm / old.paper_mm);
    this.canvas.discardActiveObject();
    for (const obj of this.contentObjects()) {
      const c = obj.getCenterPoint();
      const moved = new Point(
        CENTER + (c.x - CENTER) * factor,
        CENTER + (c.y - CENTER) * factor,
      );
      obj.set({ scaleX: obj.scaleX * factor, scaleY: obj.scaleY * factor });
      obj.setPositionByOrigin(moved, "center", "center");
      obj.setCoords();
    }
    this.size = newSize;
    this.buildGuides();
    this.emitChange();
  }

  setGuidesVisible(visible) {
    this.guidesVisible = visible;
    for (const g of this.guides) g.visible = visible;
    this.canvas.requestRenderAll();
  }

  setBackground(color) {
    this.canvas.backgroundColor = color;
    this.canvas.requestRenderAll();
    this.emitChange();
  }

  async addImage(url) {
    const img = await FabricImage.fromURL(url);
    this.coverPaper(img);
    this.canvas.add(img);
    this.canvas.setActiveObject(img);
    return img;
  }

  // Bild fuellt die ganze Papiereinlage (wie CSS object-fit: cover), weil das Motiv laut
  // Datenblatt bis zum Beschnitt auslaufen muss; sonst blitzt am Rand Hintergrund durch.
  coverPaper(img) {
    const rotated = Math.round(img.angle / 90) % 2 !== 0;
    const w = rotated ? img.height : img.width;
    const h = rotated ? img.width : img.height;
    const scale = CANVAS_PX / Math.min(w, h);
    img.set({ scaleX: scale, scaleY: scale });
    img.setPositionByOrigin(new Point(CENTER, CENTER), "center", "center");
    img.setCoords();
    this.canvas.requestRenderAll();
    this.emitChange();
  }

  addText(text, { fontFamily, fill, fontSize }) {
    const obj = new IText(text, {
      fontFamily,
      fill,
      fontSize,
      textAlign: "center",
      originX: "center",
      originY: "center",
      left: CENTER,
      top: CENTER,
    });
    this.canvas.add(obj);
    this.canvas.setActiveObject(obj);
    return obj;
  }

  rotateActive(delta) {
    const obj = this.canvas.getActiveObject();
    if (!obj) return;
    obj.rotate((obj.angle + delta) % 360);
    obj.setCoords();
    this.canvas.requestRenderAll();
    this.emitChange();
  }

  removeActive() {
    const objs = this.canvas.getActiveObjects();
    if (!objs.length) return;
    this.canvas.discardActiveObject();
    this.canvas.remove(...objs);
  }

  moveActive(direction) {
    const obj = this.canvas.getActiveObject();
    if (!obj) return;
    const contentCount = this.contentObjects().length;
    const index = this.canvas.getObjects().indexOf(obj);
    if (direction > 0 && index < contentCount - 1) {
      this.canvas.bringObjectForward(obj);
    } else if (direction < 0 && index > 0) {
      this.canvas.sendObjectBackwards(obj);
    }
    this.keepGuidesOnTop();
    this.emitChange();
  }

  clear() {
    this.canvas.discardActiveObject();
    this.canvas.remove(...this.contentObjects());
    this.setBackground("#ffffff");
  }

  // Rendert ohne Hilfslinien und Auswahlrahmen; optional nur einen Ausschnitt.
  render({ multiplier = 1, crop = null } = {}) {
    return this.canvas.toCanvasElement(multiplier, {
      ...(crop ?? {}),
      filter: (o) => !o.isGuide,
    });
  }
}
