export type Crop = { zoom: number; x: number; y: number; turns: number };
export const centered: Crop = { zoom: 1, x: 0, y: 0, turns: 0 };

// Offsets are fractions of the square, independent of preview size and screen rotation.
export function cropGeometry(width: number, height: number, crop: Crop) {
  const zoom = Math.max(1, Math.min(4, crop.zoom));
  const scale = zoom / Math.min(width, height);
  const rotated = crop.turns % 2 !== 0;
  const clamp = (offset: number, length: number) => {
    const edge = Math.max(0, (length * scale - 1) / 2);
    return edge ? Math.max(-edge, Math.min(edge, offset)) : 0;
  };
  return { zoom, scale, turns: crop.turns % 4,
    x: clamp(crop.x, rotated ? height : width), y: clamp(crop.y, rotated ? width : height) };
}
