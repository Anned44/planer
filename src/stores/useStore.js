import { create } from "zustand";

const SEED = [
  { id: "p1", name: "Agape Botanicals", color: "#C97B5A" },
  { id: "p2", name: "Andy.net v3", color: "#7A2E43" },
  { id: "p3", name: "Anne Workspace", color: "#8A9A7B" },
  { id: "p4", name: "Lovecalls", color: "#C98B8B" },
  { id: "p5", name: "AP Studio", color: "#D4A04C" },
  { id: "p6", name: "DyC", color: "#9A8AB0" },
];

export const useStore = create((set) => ({
  user: null, setUser: (user) => set({ user }),
  space: "cal", setSpace: (space) => set({ space }),
  calView: "week", setCalView: (calView) => set({ calView }),
  settings: { startHour: 7, endHour: 22 }, setSettings: (settings) => set({ settings }),
  projects: SEED, setProjects: (projects) => set({ projects }),
  tasks: [], setTasks: (tasks) => set({ tasks }),
  blocks: [], setBlocks: (blocks) => set({ blocks }),
  notes: { title: "", blocks: [] }, setNotes: (notes) => set({ notes }),
  cards: [], setCards: (cards) => set({ cards }),
  clips: [], setClips: (clips) => set({ clips }),
}));
