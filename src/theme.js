export const T = {
  cream: "#0a0810",
  creamDeep: "#141020",
  card: "rgba(255,255,255,.03)",
  ink: "#d8d1e3",
  inkSoft: "#534c61",
  line: "rgba(255,255,255,.06)",
  vino: "#5A7AAA",
};
export const PALETTE = [
  "#C97B5A","#5A7AAA","#8A9A7B","#C98B8B",
  "#c9a56b","#9b7ab8","#5E8B7E","#B86A4F","#A36A8B","#6B7FB0",
];
export const PRIORITY = {
  alta: { label: "Alta", color: "#C97B5A", rank: 0 },
  media: { label: "Media", color: "#c9a56b", rank: 1 },
  baja: { label: "Baja", color: "#8A9A7B", rank: 2 },
};
export const CATEGORIES = {
  ancla: { label: "Ancla", color: "#5A7AAA", icon: "Anchor" },
  movimiento: { label: "Movimiento", color: "#8A9A7B", icon: "Footprints" },
  creativo: { label: "Creativo", color: "#C97B5A", icon: "Lightbulb" },
  aprendizaje: { label: "Aprendizaje", color: "#9b7ab8", icon: "BookOpen" },
  descanso: { label: "Descanso", color: "#6B7FB0", icon: "Moon" },
  fuera: { label: "Fuera de casa", color: "#c9a56b", icon: "MapPin" },
};
export const CATEGORY_LIST = Object.entries(CATEGORIES).map(([key, v]) => ({ key, ...v }));
export function hexA(hex, a) {
  const h = hex.replace("#", "");
  const r = parseInt(h.slice(0, 2), 16);
  const g = parseInt(h.slice(2, 4), 16);
  const b = parseInt(h.slice(4, 6), 16);
  return `rgba(${r},${g},${b},${a})`;
}
