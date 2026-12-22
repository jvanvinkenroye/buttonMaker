// Fabric.js wird als UMD-Bundle geladen und haengt am globalen Objekt.
const { Canvas, Circle, Control, FabricImage, IText, Point, controlsUtils } = window.fabric;

import { buildCurvedText } from "./curved-text.js";

// Feste Pixelgroesse der Arbeitsflaeche; die echte Groesse in mm entsteht erst beim Export.
export const CANVAS_PX = 520;
const CENTER = CANVAS_PX / 2;

const GUIDE_STYLES = {
  paper: { stroke: "#9aa3ad", strokeDashArray: [4, 4] },
  outer: { stroke: "#1d232b", strokeDashArray: null },
  motif: { stroke: "#d2453c", strokeDashArray: [6, 4] },
  safe: { stroke: "#2f7ad1", strokeDashArray: [2, 4] },
};

// Skaliert proportional um den Mittelpunkt, egal an welchem Anfasser gezogen wird.
// Bei einem Bild, das die Papiereinlage fuellt, liegen die Ecken ausserhalb der
// Arbeitsflaeche; so reicht jeder sichtbare Anfasser zum Zoomen.
function scaleFromCenter(eventData, transform, x, y) {
  const target = transform.target;
  const center = target.getCenterPoint();
  const startDist = Math.hypot(transform.ex - center.x, transform.ey - center.y);
  if (startDist < 1) return false;
  const dist = Math.hypot(x - center.x, y - center.y);
  const scale = Math.max(0.01, transform.original.scaleX * (dist / startDist));
  target.set({ scaleX: scale, scaleY: scale });
  target.setPositionByOrigin(center, "center", "center");
  return true;
}

const SCALE_CONTROL_KEYS = ["tl", "tr", "bl", "br", "ml", "mr", "mt", "mb"];

function useCenteredScaling(img) {
  const controls = { ...img.controls };
  for (const key of SCALE_CONTROL_KEYS) {
    const base = controls[key];
    controls[key] = new Control({
      x: base.x,
      y: base.y,
      cursorStyleHandler: controlsUtils.scaleCursorStyleHandler,
      actionHandler: controlsUtils.wrapWithFireEvent("scaling", scaleFromCenter),
      actionName: "scale",
    });
  }
  img.controls = controls;
}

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
      targetFindTolerance: 6,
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
    this.bindTouchGestures();
  }

  // Anzeige an den verfuegbaren Platz anpassen (Handy); intern bleiben es CANVAS_PX,
  // Fabric rechnet Zeigerkoordinaten bei cssOnly selbst um.
  fitTo(displayPx) {
    const px = `${Math.round(displayPx)}px`;
    this.canvas.setDimensions({ width: px, height: px }, { cssOnly: true });
    this.canvas.calcOffset();
  }

  get pxPerMm() {
    return CANVAS_PX / this.size.paper_mm;
  }

  radiusPx(ring) {
    return (this.size[`${ring}_mm`] * this.pxPerMm) / 2;
  }

  static isCurved(obj) {
    return Boolean(obj?.curvedText);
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

    // Bogentext durch Ziehen um die Buttonmitte drehen.
    let drag = null;
    const pointerAngle = (e) => {
      const p = this.canvas.getScenePoint(e);
      return (Math.atan2(p.x - CENTER, -(p.y - CENTER)) * 180) / Math.PI;
    };
    this.canvas.on("mouse:down", (opt) => {
      if (!ButtonEditor.isCurved(opt.target) || this.pinch) return;
      drag = {
        target: opt.target,
        start: pointerAngle(opt.e),
        offset: opt.target.curvedText.offsetDeg,
      };
    });
    this.canvas.on("mouse:move", (opt) => {
      if (!drag || this.pinch) return;
      let deg = drag.offset + pointerAngle(opt.e) - drag.start;
      deg = ((((deg + 180) % 360) + 360) % 360) - 180;
      drag.target = this.updateCurvedText(drag.target, { offsetDeg: Math.round(deg) }, false);
    });
    this.canvas.on("mouse:up", () => {
      if (!drag) return;
      drag = null;
      this.emitChange();
    });

    // Mausrad zoomt das ausgewaehlte Objekt um seinen Mittelpunkt, nicht die Ansicht.
    this.canvas.on("mouse:wheel", (opt) => {
      const obj = this.canvas.getActiveObject();
      if (!obj) return;
      opt.e.preventDefault();
      const factor = Math.exp(-opt.e.deltaY / 500);
      if (ButtonEditor.isCurved(obj)) {
        const size = Math.max(4, obj.curvedText.fontSize * factor);
        this.updateCurvedText(obj, { fontSize: size });
      } else {
        this.scaleAroundCenter(obj, factor);
      }
      this.emitChange();
    });
  }

  // Zwei Finger: ausgewaehltes Objekt zoomen und drehen (Fabric kennt keine Pinch-Gesten).
  bindTouchGestures() {
    const el = this.canvas.upperCanvasEl;
    const geometry = (touches) => {
      const [a, b] = touches;
      const dx = b.clientX - a.clientX;
      const dy = b.clientY - a.clientY;
      return { dist: Math.hypot(dx, dy), angle: (Math.atan2(dy, dx) * 180) / Math.PI };
    };

    el.addEventListener(
      "touchstart",
      (e) => {
        if (e.touches.length !== 2) return;
        e.preventDefault();
        // Laufende Geste nicht neu erfassen, sonst wuerden die temporaeren Sperren
        // als Originalzustand gespeichert.
        if (this.pinch) return;
        const obj = this.canvas.getActiveObject();
        if (!obj) return;
        // IText sperrt im Bearbeitungsmodus selbst die Bewegung und stellt die Sperren
        // beim Verlassen wieder her; das wuerde mit unseren Sperren kollidieren.
        if (obj.isEditing) obj.exitEditing();
        const g = geometry(e.touches);
        this.pinch = {
          obj,
          dist: g.dist,
          angle: g.angle,
          scale: obj.scaleX,
          objAngle: obj.angle,
          fontSize: obj.curvedText?.fontSize,
          offsetDeg: obj.curvedText?.offsetDeg,
          locks: [obj.lockMovementX, obj.lockMovementY],
        };
        // Waehrend der Geste soll der erste Finger das Objekt nicht verschieben.
        obj.set({ lockMovementX: true, lockMovementY: true });
      },
      { passive: false },
    );

    el.addEventListener(
      "touchmove",
      (e) => {
        if (!this.pinch || e.touches.length !== 2) return;
        e.preventDefault();
        const g = geometry(e.touches);
        const ratio = g.dist / this.pinch.dist;
        const rot = g.angle - this.pinch.angle;
        const p = this.pinch;
        if (ButtonEditor.isCurved(p.obj)) {
          p.obj = this.updateCurvedText(
            p.obj,
            { fontSize: Math.max(4, p.fontSize * ratio), offsetDeg: Math.round(p.offsetDeg + rot) },
            false,
          );
          p.obj.set({ lockMovementX: true, lockMovementY: true });
        } else {
          const center = p.obj.getCenterPoint();
          const s = p.scale * ratio;
          p.obj.set({ scaleX: s, scaleY: s, angle: p.objAngle + rot });
          p.obj.setPositionByOrigin(center, "center", "center");
          p.obj.setCoords();
          this.canvas.requestRenderAll();
        }
        this.emitChange();
      },
      { passive: false },
    );

    const end = (e) => {
      if (!this.pinch || e.touches.length >= 2) return;
      const { obj, locks } = this.pinch;
      obj.set({ lockMovementX: locks[0], lockMovementY: locks[1] });
      this.pinch = null;
      this.emitChange();
    };
    el.addEventListener("touchend", end);
    el.addEventListener("touchcancel", end);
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
    this.size = newSize;
    for (const obj of this.contentObjects()) {
      if (ButtonEditor.isCurved(obj)) {
        // Radius ist relativ zur Sicherheitszone gespeichert und passt sich selbst an.
        const { fontSize, spacing } = obj.curvedText;
        this.updateCurvedText(
          obj,
          { fontSize: fontSize * factor, spacing: spacing * factor },
          false,
          false,
        );
        continue;
      }
      const c = obj.getCenterPoint();
      const moved = new Point(
        CENTER + (c.x - CENTER) * factor,
        CENTER + (c.y - CENTER) * factor,
      );
      obj.set({ scaleX: obj.scaleX * factor, scaleY: obj.scaleY * factor });
      obj.setPositionByOrigin(moved, "center", "center");
      obj.setCoords();
    }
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
    useCenteredScaling(img);
    this.coverPaper(img);
    this.canvas.add(img);
    this.canvas.setActiveObject(img);
    return img;
  }

  // Bild fuellt die ganze Papiereinlage (wie CSS object-fit: cover), weil das Motiv laut
  // Datenblatt bis zum Beschnitt auslaufen muss; sonst blitzt am Rand Hintergrund durch.
  // Seitenlaengen so, wie das Bild nach 90-Grad-Drehungen auf der Flaeche liegt.
  static imageBox(img) {
    const rotated = Math.round(img.angle / 90) % 2 !== 0;
    return rotated ? { w: img.height, h: img.width } : { w: img.width, h: img.height };
  }

  // Skalierung, bei der das Bild die ganze Papiereinlage bedeckt.
  coverScale(img) {
    const { w, h } = ButtonEditor.imageBox(img);
    return CANVAS_PX / Math.min(w, h);
  }

  // Skalierung, bei der das ganze Bild in den Kreis "Max. Motiv" passt; runde
  // Vorlagen liegen dann genau auf dem sichtbaren Bereich.
  containScale(img) {
    const { w, h } = ButtonEditor.imageBox(img);
    return (2 * this.radiusPx("motif")) / Math.max(w, h);
  }

  setImageScale(img, scale, { recenter = false } = {}) {
    const center = recenter ? new Point(CENTER, CENTER) : img.getCenterPoint();
    img.set({ scaleX: scale, scaleY: scale });
    img.setPositionByOrigin(center, "center", "center");
    img.setCoords();
    this.canvas.requestRenderAll();
    this.emitChange();
  }

  coverPaper(img) {
    this.setImageScale(img, this.coverScale(img), { recenter: true });
  }

  containMotif(img) {
    this.setImageScale(img, this.containScale(img), { recenter: true });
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

  addCurvedText(spec) {
    const group = buildCurvedText(spec, new Point(CENTER, CENTER), this.radiusPx("safe"));
    if (!group) return null;
    this.canvas.add(group);
    this.canvas.setActiveObject(group);
    return group;
  }

  // Ersetzt ein Objekt an derselben Ebenenposition (Bogentext wird immer neu gebaut).
  replaceObject(oldObj, newObj, select = true) {
    const index = this.canvas.getObjects().indexOf(oldObj);
    const wasActive = this.canvas.getActiveObject() === oldObj;
    this.canvas.remove(oldObj);
    this.canvas.insertAt(index, newObj);
    if (select && wasActive) this.canvas.setActiveObject(newObj);
    this.canvas.requestRenderAll();
    return newObj;
  }

  updateCurvedText(group, patch, emit = true, select = true) {
    const spec = { ...group.curvedText, ...patch };
    const next = buildCurvedText(spec, new Point(CENTER, CENTER), this.radiusPx("safe"));
    if (!next) return group;
    this.replaceObject(group, next, select);
    if (emit) this.emitChange();
    return next;
  }

  // Wandelt zwischen geradem Text (IText) und Bogentext um.
  convertText(obj, curve) {
    if (curve && obj instanceof IText) {
      const spec = {
        text: obj.text,
        fontFamily: obj.fontFamily,
        fill: obj.fill,
        fontSize: obj.fontSize * obj.scaleY,
        ...curve,
      };
      const next = buildCurvedText(spec, new Point(CENTER, CENTER), this.radiusPx("safe"));
      return next ? this.replaceObject(obj, next) : obj;
    }
    if (!curve && ButtonEditor.isCurved(obj)) {
      const { text, fontFamily, fill, fontSize } = obj.curvedText;
      const next = new IText(text, {
        fontFamily,
        fill,
        fontSize,
        textAlign: "center",
        originX: "center",
        originY: "center",
        left: CENTER,
        top: CENTER,
      });
      return this.replaceObject(obj, next);
    }
    return obj;
  }

  rotateActive(delta) {
    const obj = this.canvas.getActiveObject();
    if (!obj) return;
    if (ButtonEditor.isCurved(obj)) {
      let deg = obj.curvedText.offsetDeg + delta;
      deg = ((((deg + 180) % 360) + 360) % 360) - 180;
      this.updateCurvedText(obj, { offsetDeg: deg });
      return;
    }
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
