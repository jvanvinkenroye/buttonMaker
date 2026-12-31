// Text along an arc around the button centre.
// Fabric's built-in "text on path" is documented as unfinished (bounding box, editing),
// so every character becomes its own text object inside a group.
const { FabricText, Group } = window.fabric;

// Outline around text: width in percent of the font size. The stroke is painted
// before the fill, so only its outer half shows and the glyphs keep their weight.
export function outlineProps({ fontSize, outline = 0, outlineColor = "#ffffff" }) {
  if (!outline) return { stroke: null, strokeWidth: 0 };
  return {
    stroke: outlineColor,
    strokeWidth: (fontSize * outline) / 50,
    paintFirst: "stroke",
    strokeLineJoin: "round",
  };
}

export const CURVE_DEFAULTS = {
  side: "top", // "top": arc at the top, reads clockwise; "bottom": arc at the bottom
  radiusPct: 100, // percent of the safe zone radius
  offsetDeg: 0, // rotation around the button centre
  spacing: 2, // extra letter spacing in px
};

// spec: { text, fontFamily, fill, fontSize, outline, outlineColor, side, radiusPct,
//         offsetDeg, spacing }
// center: circle centre in canvas coordinates, safeRadius: radius in px
export function buildCurvedText(spec, center, safeRadius) {
  // An arc has one line; a line break would count as a glyph two lines high.
  const chars = [...spec.text.replace(/\s*\n\s*/g, " ")].map(
    (ch) =>
      new FabricText(ch, {
        fontFamily: spec.fontFamily,
        fontSize: spec.fontSize,
        fill: spec.fill,
        ...outlineProps(spec),
        originX: "center",
        originY: "center",
      }),
  );
  if (!chars.length) return null;

  // The outer edge of the glyphs sits on the chosen radius, so "100 %" reaches exactly
  // to the safe zone; the glyph centre sits half a height further in.
  const outer = (safeRadius * spec.radiusPct) / 100;
  const charHeight = Math.max(...chars.map((c) => c.height));
  const r = Math.max(outer - charHeight / 2, 1);

  const advances = chars.map((c) => c.width + spec.spacing);
  const total = advances.reduce((a, b) => a + b, 0) - spec.spacing;
  const offset = (spec.offsetDeg * Math.PI) / 180;
  const top = spec.side !== "bottom";

  let run = -total / 2;
  chars.forEach((c, i) => {
    const a = (run + c.width / 2) / r; // arc angle of the glyph, 0 = middle of the text
    run += advances[i];
    // Top: angle from 12 o'clock clockwise, glyphs point outwards.
    // Bottom: angle from 6 o'clock counter-clockwise, glyphs point inwards.
    const theta = top ? a + offset : Math.PI - a + offset;
    c.set({
      left: center.x + r * Math.sin(theta),
      top: center.y - r * Math.cos(theta),
      angle: ((top ? theta : theta - Math.PI) * 180) / Math.PI,
    });
  });

  return new Group(chars, {
    curvedText: { ...spec },
    // Curved text is controlled from the side panel and by dragging (= rotating around
    // the centre); free moving or scaling would detach it from the circle.
    lockMovementX: true,
    lockMovementY: true,
    hasControls: false,
    perPixelTargetFind: true,
    hoverCursor: "grab",
    moveCursor: "grabbing",
  });
}
