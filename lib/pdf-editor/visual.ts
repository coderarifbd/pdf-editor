export type Matrix = [number, number, number, number, number, number];

export function visualPoint(matrix: Matrix | null | undefined, x: number, y: number) {
  if (!matrix) return [x, y] as const;
  const [a, b, c, d, e, f] = matrix;
  return [a * x + c * y + e, b * x + d * y + f] as const;
}

export function visualBox(matrix: Matrix | null | undefined, x: number, y: number, width: number, height: number) {
  const corners = [
    visualPoint(matrix, x, y),
    visualPoint(matrix, x + width, y),
    visualPoint(matrix, x, y + height),
    visualPoint(matrix, x + width, y + height),
  ];
  const xs = corners.map((point) => point[0]);
  const ys = corners.map((point) => point[1]);
  const left = Math.min(...xs);
  const top = Math.min(...ys);
  return { x: left, y: top, width: Math.max(...xs) - left, height: Math.max(...ys) - top };
}

export function visualAngle(matrix: Matrix | null | undefined, angle: number) {
  if (!matrix) return angle;
  const [a, b, c, d] = matrix;
  const rad = (angle * Math.PI) / 180;
  const dx = a * Math.cos(rad) + c * Math.sin(rad);
  const dy = b * Math.cos(rad) + d * Math.sin(rad);
  return (Math.atan2(dy, dx) * 180) / Math.PI;
}

export function isOffAxis(angle: number) {
  const turn = Math.abs(angle % 90);
  return turn > 2 && turn < 88;
}
