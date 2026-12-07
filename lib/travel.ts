export const speeds = {
  car: 60,
  bus: 45,
  train: 75,
  flight: 650,
  bike: 40,
  walk: 5,
};
export type Mode = keyof typeof speeds;
export const modes = Object.keys(speeds) as Mode[];
export function distance(
  a: { lat: number | null; lng: number | null },
  b: { lat: number | null; lng: number | null },
) {
  if (a.lat === null || b.lat === null || a.lng === null || b.lng === null)
    return null;
  const rad = (n: number) => (n * Math.PI) / 180,
    d =
      Math.sin(rad(b.lat - a.lat) / 2) ** 2 +
      Math.cos(rad(a.lat)) *
        Math.cos(rad(b.lat)) *
        Math.sin(rad(b.lng - a.lng) / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(Math.min(1, d)));
}
