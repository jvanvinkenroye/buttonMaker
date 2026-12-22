// Fabric.js is loaded as a UMD bundle and lives on the global object.
const { Canvas, Circle, Control, FabricImage, IText, Point, controlsUtils } = window.fabric;

import { buildCurvedText } from "./curved-text.js";

// Fixed pixel size of the canvas; the real size in mm only comes in at export.
export const CANVAS_PX = 520;
const CENTER = CANVAS_PX / 2;

const GUIDE_STYLES = {
  paper: { stroke: "#9aa3ad", strokeDashArray: [4, 4] },
  outer: { stroke: "#1d232b", strokeDashArray: null },
  motif: { stroke: "#d2453c", strokeDashArray: [6, 4] },
  safe: { stroke: "#2f7ad1", strokeDashArray: [2, 4] },
};

// Scales proportionally around the centre, whichever handle is dragged. When an image
// fills the paper insert its corners lie outside the canvas, so any visible handle
// has to be enough for zooming.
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
    // Everything outside the paper insert is clipped, on screen and in the export.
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

  // Fit the display to the available space (phones); internally it stays CANVAS_PX,
  // and Fabric converts pointer coordinates itself with cssOnly.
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
    if (this.silent) return;
    for (const fn of this.listeners) fn(this);
  }

  // Replaces all content at once (restore, undo) with a single change event.
  replaceContent(objects, background) {
    this.silent = true;
    try {
      this.canvas.discardActiveObject();
      this.canvas.remove(...this.contentObjects());
      this.canvas.backgroundColor = background;
      this.buildGuides();
      if (objects.length) this.canvas.insertAt(0, ...objects);
      this.keepGuidesOnTop();
    } finally {
      this.silent = false;
    }
    this.emitChange();
  }

  // Guides are ordinary objects on top, but cannot be grabbed and are filtered out
  // of exports.
  buildGuides() {
    for (const g of this.guides) this.canvas.remove(g);
    this.guides = Object.entries(GUIDE_STYLES).map(([ring, style]) => {
      // The paper ring sits exactly on the clip edge; inset it slightly so it stays visible.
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

    // Dragging curved text rotates it around the button centre.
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

    // The mouse wheel zooms the selected object around its centre, not the view.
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

  // Two fingers zoom and rotate the selected object (Fabric has no pinch gestures).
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
        // Do not restart a running gesture, or the temporary locks would be saved as
        // the original state.
        if (this.pinch) return;
        const obj = this.canvas.getActiveObject();
        if (!obj) return;
        // IText locks movement itself while editing and restores the locks when it
        // exits; that would clash with our locks.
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
        // During the gesture the first finger must not move the object.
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
    // Scale the content so it keeps its size relative to the motif circle.
    const factor =
      newSize.motif_mm / newSize.paper_mm / (old.motif_mm / old.paper_mm);
    this.canvas.discardActiveObject();
    this.size = newSize;
    for (const obj of this.contentObjects()) {
      if (ButtonEditor.isCurved(obj)) {
        // The radius is stored relative to the safe zone and adapts by itself.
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

  async createImage(url, imageId) {
    const img = await FabricImage.fromURL(url);
    img.imageId = imageId;
    useCenteredScaling(img);
    return img;
  }

  async addImage(url, imageId) {
    const img = await this.createImage(url, imageId);
    this.silent = true;
    this.coverPaper(img);
    this.silent = false;
    this.canvas.add(img);
    this.canvas.setActiveObject(img);
    return img;
  }

  // Side lengths as the image lies on the canvas after 90-degree rotations.
  static imageBox(img) {
    const rotated = Math.round(img.angle / 90) % 2 !== 0;
    return rotated ? { w: img.height, h: img.width } : { w: img.width, h: img.height };
  }

  // Scale at which the image covers the whole paper insert (like object-fit: cover);
  // the data sheet wants the design to bleed to the cut, or the background shows.
  coverScale(img) {
    const { w, h } = ButtonEditor.imageBox(img);
    return CANVAS_PX / Math.min(w, h);
  }

  // Scale at which the whole image fits the "max. motif" circle; round artwork then
  // sits exactly on the visible area.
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


  createText(text, { fontFamily, fill, fontSize }) {
    return new IText(text, {
      fontFamily,
      fill,
      fontSize,
      textAlign: "center",
      originX: "center",
      originY: "center",
      left: CENTER,
      top: CENTER,
    });
  }

  createCurvedText(spec) {
    return buildCurvedText(spec, new Point(CENTER, CENTER), this.radiusPx("safe"));
  }

  addText(text, style) {
    const obj = this.createText(text, style);
    this.canvas.add(obj);
    this.canvas.setActiveObject(obj);
    return obj;
  }

  addCurvedText(spec) {
    const group = this.createCurvedText(spec);
    if (!group) return null;
    this.canvas.add(group);
    this.canvas.setActiveObject(group);
    return group;
  }

  // Replaces an object at the same layer position (curved text is always rebuilt).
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
    const next = this.createCurvedText({ ...group.curvedText, ...patch });
    if (!next) return group;
    this.replaceObject(group, next, select);
    if (emit) this.emitChange();
    return next;
  }

  // Converts between straight text (IText) and curved text.
  convertText(obj, curve) {
    if (curve && obj instanceof IText) {
      const spec = {
        text: obj.text,
        fontFamily: obj.fontFamily,
        fill: obj.fill,
        fontSize: obj.fontSize * obj.scaleY,
        ...curve,
      };
      const next = this.createCurvedText(spec);
      return next ? this.replaceObject(obj, next) : obj;
    }
    if (!curve && ButtonEditor.isCurved(obj)) {
      const next = this.createText(obj.curvedText.text, obj.curvedText);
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
    this.replaceContent([], "#ffffff");
  }

  // Renders without guides and selection frame; optionally only a crop.
  render({ multiplier = 1, crop = null } = {}) {
    return this.canvas.toCanvasElement(multiplier, {
      ...(crop ?? {}),
      filter: (o) => !o.isGuide,
    });
  }
}
