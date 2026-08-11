import { useState, useEffect, useRef } from "react";
import { ChevronLeft, ChevronRight, Plus, X, Check, Calendar, Trash2, Folder, Settings, Circle, CircleDot, CheckCircle2, Flag, Repeat, Play, Pause, RotateCcw, SkipForward, Timer, ArrowUpDown, ZoomIn, ZoomOut, Maximize, Pin, Image as ImageIcon, Link2, ListChecks, Anchor, Footprints, Lightbulb, BookOpen, Moon, MapPin, Eye, EyeOff } from "lucide-react";
import { select as d3select } from "d3-selection";
import { zoom as d3zoom, zoomIdentity as d3zoomIdentity } from "d3-zoom";
import "d3-transition"; // añade .transition() a las selecciones de d3-selection
const d3 = { select: d3select, zoom: d3zoom, zoomIdentity: d3zoomIdentity };
import { T, PALETTE, PRIORITY, hexA, CATEGORIES, CATEGORY_LIST } from "./theme";
const CATEGORY_ICONS = { Anchor, Footprints, Lightbulb, BookOpen, Moon, MapPin };
const CatIcon = ({ name, size, color }) => { const Ic = CATEGORY_ICONS[name]; return Ic ? <Ic size={size} color={color} /> : null; };
if (!window.storage) {
  window.storage = {
    get: async (k) => { const v = localStorage.getItem(k); return v ? { value: v } : null; },
    set: async (k, v) => { localStorage.setItem(k, v); return true; },
  };
}

// ---------- Theme ----------
// T imported from theme.js
// PALETTE imported
// PRIORITY imported
const STORAGE_KEY = "tu-semana-v1";
const HABITLOG_KEY = "tu-semana-habitlog-v1";
const CANVAS_KEY = "tu-semana-canvas-v1";
const CARD_COLORS = ["#D4A04C", "#C97B5A", "#8A9A7B", "#C98B8B", "#9A8AB0", "#6B7FB0"];
const WORLD = 4000;
const HOUR_PX = 56, PX_PER_MIN = HOUR_PX / 60, SNAP = 15;

// Valores por defecto según el tipo de tile del canvas.
function cardDefaults(kind) {
  if (kind === "checklist") return { items: [{ text: "", done: false }] };
  if (kind === "image") return { url: "", caption: "" };
  if (kind === "link") return { url: "", title: "" };
  if (kind === "task") return { taskId: null };
  return { text: "" };
}
// Etiqueta corta para mostrar una tile anclada dentro del calendario (vista mensual).
function cardLabel(c, tasks) {
  const kind = c.kind || "text";
  if (kind === "checklist") { const items = c.items || []; return `${items.filter((i) => i.done).length}/${items.length || 0} · checklist`; }
  if (kind === "image") return c.caption || "Imagen";
  if (kind === "link") return c.title || c.url || "Enlace";
  if (kind === "task") { const t = tasks.find((x) => x.id === c.taskId); return t ? t.title : "Tarea"; }
  return c.text || "Nota";
}

// ---------- Date helpers ----------
const pad = (n) => String(n).padStart(2, "0");
const toKey = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parseKey = (k) => { const [y, m, d] = k.split("-").map(Number); return new Date(y, m - 1, d); };
function getMonday(input) { const d = new Date(input); d.setHours(0, 0, 0, 0); const day = d.getDay(); const diff = d.getDate() - day + (day === 0 ? -6 : 1); return new Date(d.getFullYear(), d.getMonth(), diff); }
const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
const dayIndexMon = (d) => (d.getDay() + 6) % 7;
const DAYS = ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"];
const DAYFULL = ["lunes", "martes", "miércoles", "jueves", "viernes", "sábado", "domingo"];
const DAYCHIP = ["L", "M", "X", "J", "V", "S", "D"];
const MONTHS = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
function fmtTime(m) { const h = Math.floor(m / 60), mm = m % 60, ap = h < 12 ? "am" : "pm", hh = h % 12 || 12; return mm ? `${hh}:${pad(mm)}${ap}` : `${hh}${ap}`; }
const minToHHMM = (m) => `${pad(Math.floor(m / 60))}:${pad(m % 60)}`;
const hhmmToMin = (s) => { const [h, m] = s.split(":").map(Number); return h * 60 + m; };
const fmtShortDate = (k) => { const d = parseKey(k); return `${d.getDate()} ${MONTHS[d.getMonth()].slice(0, 3)}`; };
const uid = () => Math.random().toString(36).slice(2, 10);
const monthOf = (dateKey) => dateKey.slice(0, 7);

// Guarda en window.storage con debounce: evita un round-trip por cada tecla/arrastre.
// El guardado se agrupa y solo se dispara `delay` ms después del último cambio.
function useDebouncedSave(ready, key, value, delay = 600) {
  useEffect(() => {
    if (!ready) return;
    const t = setTimeout(() => {
      window.storage.set(key, JSON.stringify(value)).catch((e) => console.error(e));
    }, delay);
    return () => clearTimeout(t);
  }, [ready, key, value, delay]);
}

const SEED_PROJECTS = [
  { id: "p1", name: "Ágape Botanicals", color: "#C97B5A" }, { id: "p2", name: "Andy.net v3", color: "#7A2E43" },
  { id: "p3", name: "Anne Workspace", color: "#8A9A7B" }, { id: "p4", name: "Lovecalls", color: "#C98B8B" },
  { id: "p5", name: "AP Studio", color: "#D4A04C" }, { id: "p6", name: "DyC", color: "#9A8AB0" },
];

function collectDayBlocks(blocks, date) {
  const idx = dayIndexMon(date), dk = toKey(date), items = [];
  blocks.forEach((b) => { if (b.recurring) { if (b.recurDays?.includes(idx)) items.push({ block: b, dateKey: dk }); } else if (b.dateKey === dk) items.push({ block: b, dateKey: dk }); });
  return items;
}

export default function App() {
  const [loaded, setLoaded] = useState(false);
  const [projects, setProjects] = useState([]);
  const [tasks, setTasks] = useState([]);
  const [blocks, setBlocks] = useState([]);
  const [settings, setSettings] = useState({ startHour: 7, endHour: 22, showCategoryColors: true });
  const [habitLog, setHabitLog] = useState({});
  const [cards, setCards] = useState([]);
  const [canvasFocus, setCanvasFocus] = useState(null);
  const [space, setSpace] = useState("cal");     // cal | tasks | notes | canvas
  const [calView, setCalView] = useState("week"); // day | week | month
  const [sideTab, setSideTab] = useState("tasks"); // focus | projects | tasks
  const [cursor, setCursor] = useState(() => { const d = new Date(); d.setHours(0, 0, 0, 0); return d; });

  const [blockModal, setBlockModal] = useState(null);
  const [taskModal, setTaskModal] = useState(false);
  const [projModal, setProjModal] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [protocolOpen, setProtocolOpen] = useState(false);
  const dragRef = useRef(null);
  const [nowMin, setNowMin] = useState(() => { const n = new Date(); return n.getHours() * 60 + n.getMinutes(); });
  useEffect(() => { const t = setInterval(() => { const n = new Date(); setNowMin(n.getHours() * 60 + n.getMinutes()); }, 60000); return () => clearInterval(t); }, []);

  useEffect(() => {
    (async () => {
      try {
        const r = await window.storage.get(STORAGE_KEY);
        if (r && r.value) {
          const d = JSON.parse(r.value);
          setProjects(d.projects || SEED_PROJECTS); setTasks(d.tasks || []);
          const migrated = (d.blocks || []).map((b) => b.startMin != null ? b : { ...b, startMin: (b.startHour ?? 8) * 60, endMin: (b.endHour ?? 9) * 60 }).map(({ startHour, endHour, ...rest }) => rest);
          setBlocks(migrated); setSettings({ startHour: 7, endHour: 22, showCategoryColors: true, ...(d.settings || {}) });
        } else setProjects(SEED_PROJECTS);
      } catch { setProjects(SEED_PROJECTS); }
      try {
        const hl = await window.storage.get(HABITLOG_KEY);
        if (hl && hl.value) setHabitLog(JSON.parse(hl.value));
      } catch {}
      try {
        const cv = await window.storage.get(CANVAS_KEY);
        if (cv && cv.value) setCards(JSON.parse(cv.value));
      } catch {}
      setLoaded(true);
    })();
  }, []);
  useDebouncedSave(loaded, STORAGE_KEY, { projects, tasks, blocks, settings });
  useDebouncedSave(loaded, HABITLOG_KEY, habitLog);
  useDebouncedSave(loaded, CANVAS_KEY, cards);

  const projById = (id) => projects.find((p) => p.id === id);
  const dayStartMin = settings.startHour * 60, dayEndMin = settings.endHour * 60;
  const hours = []; for (let h = settings.startHour; h < settings.endHour; h++) hours.push(h);
  const todayKey = toKey(new Date());
  const isAssigned = (taskId) => blocks.some((b) => b.taskId === taskId);
  const visibleDays = calView === "day" ? [cursor] : Array.from({ length: 7 }, (_, i) => addDays(getMonday(cursor), i));

  const minFromY = (y) => Math.max(dayStartMin, Math.min(dayEndMin - SNAP, dayStartMin + Math.round((y / PX_PER_MIN) / SNAP) * SNAP));
  const createBlockFromTask = (task, dateKey, startMin) => setBlocks((p) => [...p, { id: uid(), dateKey, startMin, endMin: Math.min(startMin + 60, dayEndMin), projectId: task.projectId, taskId: task.id, title: task.title }]);
  const moveBlock = (blockId, dateKey, newStart) => setBlocks((prev) => prev.map((b) => { if (b.id !== blockId) return b; const dur = b.endMin - b.startMin, start = Math.max(dayStartMin, Math.min(dayEndMin - dur, newStart)); const base = { ...b, startMin: start, endMin: start + dur }; if (!b.recurring) base.dateKey = dateKey; return base; }));
  const handleDrop = (dateKey, y) => { const d = dragRef.current; if (!d) return; const min = minFromY(y); if (d.type === "task") { const t = tasks.find((x) => x.id === d.id); if (t) createBlockFromTask(t, dateKey, min); } else if (d.type === "block") moveBlock(d.id, dateKey, min); dragRef.current = null; };
  const saveBlock = (out) => { if (out.id) setBlocks((p) => p.map((b) => (b.id === out.id ? out : b))); else setBlocks((p) => [...p, { ...out, id: uid() }]); setBlockModal(null); };
  const deleteBlock = (id) => { setBlocks((p) => p.filter((b) => b.id !== id)); setBlockModal(null); };
  const cycleTask = (id) => setTasks((x) => x.map((q) => q.id === id ? { ...q, status: q.status === "todo" ? "doing" : q.status === "doing" ? "done" : "todo" } : q));
  const deleteTask = (id) => { setTasks((x) => x.filter((q) => q.id !== id)); setBlocks((x) => x.filter((b) => b.taskId !== id)); setCards((x) => x.filter((c) => !(c.kind === "task" && c.taskId === id))); };
  const openCanvasCard = (cardId) => { setSpace("canvas"); setCanvasFocus(cardId); };
  const toggleTaskOnCanvas = (task) => {
    const existing = cards.find((c) => c.kind === "task" && c.taskId === task.id);
    if (existing) { setCards((x) => x.filter((c) => c.id !== existing.id)); return; }
    const id = uid();
    setCards((cs) => [...cs, { id, x: 60 + (cs.length % 6) * 30, y: 60 + (cs.length % 6) * 30, kind: "task", taskId: task.id, dateKey: task.due || null, color: CARD_COLORS[cs.length % CARD_COLORS.length] }]);
    openCanvasCard(id);
  };
  const cycleHabit = (blockId, dateKey) => setHabitLog((prev) => {
    const key = `${blockId}|${dateKey}`, cur = prev[key];
    const next = cur === undefined ? "full" : cur === "full" ? "min" : undefined;
    const copy = { ...prev };
    if (next === undefined) delete copy[key]; else copy[key] = next;
    return copy;
  });
  const habitMonthCount = (blockId, dateKey) => Object.keys(habitLog).filter((k) => k.startsWith(blockId + "|") && k.slice(blockId.length + 1).startsWith(monthOf(dateKey))).length;

  if (!loaded) return <div style={{ background: T.cream, minHeight: 520, display: "flex", alignItems: "center", justifyContent: "center", fontFamily: "ui-sans-serif, system-ui", color: T.inkSoft }}>Cargando tu semana…</div>;

  const go = (dir) => { if (calView === "day") setCursor(addDays(cursor, dir)); else if (calView === "week") setCursor(addDays(cursor, 7 * dir)); else setCursor(new Date(cursor.getFullYear(), cursor.getMonth() + dir, 1)); };
  const wd = visibleDays;
  const label = calView === "month" ? `${MONTHS[cursor.getMonth()]} ${cursor.getFullYear()}` : calView === "day" ? `${DAYFULL[dayIndexMon(cursor)]} ${cursor.getDate()} ${MONTHS[cursor.getMonth()].slice(0, 3)}` : `${wd[0].getDate()} ${MONTHS[wd[0].getMonth()].slice(0, 3)} – ${wd[6].getDate()} ${MONTHS[wd[6].getMonth()].slice(0, 3)}`;
  const SPACES = [["cal", "Calendario"], ["tasks", "Tareas"], ["notes", "Notas"], ["canvas", "Canvas"]];

  return (
    <div style={{ background: T.cream, color: T.ink, fontFamily: "ui-sans-serif, system-ui, -apple-system", padding: 16, minHeight: 600 }}>
      {/* Header */}
      <div style={{ marginBottom: 16 }}>
        <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 8, marginBottom: 12 }}>
          <div>
            <h1 style={{ fontSize: 23, fontWeight: 700, margin: 0, letterSpacing: -0.5 }}>Tu Semana</h1>
            <p style={{ margin: "2px 0 0", fontSize: 12.5, color: T.inkSoft }}>Calendario · tareas · notas · canvas</p>
          </div>
          <button onClick={() => setSettingsOpen(true)} style={{ ...iconBtn, border: `1px solid ${T.line}`, background: T.card }}><Settings size={17} /></button>
        </div>
        {/* Spaces */}
        <div style={{ display: "flex", background: T.creamDeep, borderRadius: 11, padding: 3, gap: 2, overflowX: "auto" }}>
          {SPACES.map(([v, lbl]) => (
            <button key={v} onClick={() => setSpace(v)} style={{ flex: "1 0 auto", border: "none", borderRadius: 8, padding: "8px 16px", fontSize: 13.5, fontWeight: 600, cursor: "pointer", whiteSpace: "nowrap", background: space === v ? T.card : "transparent", color: space === v ? T.vino : T.inkSoft, boxShadow: space === v ? "0 1px 3px rgba(0,0,0,.1)" : "none" }}>{lbl}</button>
          ))}
        </div>
        {/* Calendar sub-controls */}
        {space === "cal" && (
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, flexWrap: "wrap", marginTop: 10 }}>
            <div style={{ display: "flex", gap: 4 }}>
              {[["day", "Día"], ["week", "Semana"], ["month", "Mes"]].map(([v, lbl]) => (
                <button key={v} onClick={() => setCalView(v)} style={{ border: "none", borderRadius: 8, padding: "6px 13px", fontSize: 12.5, fontWeight: 600, cursor: "pointer", background: calView === v ? T.vino : "transparent", color: calView === v ? "#fff" : T.inkSoft }}>{lbl}</button>
              ))}
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <button onClick={() => setSettings((s) => ({ ...s, showCategoryColors: !s.showCategoryColors }))} title={settings.showCategoryColors ? "Ocultar colores de categoría" : "Mostrar colores de categoría"} style={{ ...iconBtn, border: `1px solid ${T.line}`, background: settings.showCategoryColors ? hexA(T.vino, 0.12) : T.card, color: settings.showCategoryColors ? T.vino : T.inkSoft }}>{settings.showCategoryColors ? <Eye size={16} /> : <EyeOff size={16} />}</button>
              <button onClick={() => { const d = new Date(); d.setHours(0, 0, 0, 0); setCursor(d); }} style={btnGhost}>Hoy</button>
              <div style={{ display: "flex", alignItems: "center", gap: 4, background: T.card, borderRadius: 10, border: `1px solid ${T.line}`, padding: 2 }}>
                <button onClick={() => go(-1)} style={iconBtn}><ChevronLeft size={18} /></button>
                <span style={{ fontSize: 13, fontWeight: 600, minWidth: 116, textAlign: "center" }}>{label}</span>
                <button onClick={() => go(1)} style={iconBtn}><ChevronRight size={18} /></button>
              </div>
            </div>
          </div>
        )}
      </div>

      {space === "tasks" ? (
        <TableView tasks={tasks} projById={projById} todayKey={todayKey} onToggle={cycleTask} onDelete={deleteTask} onAdd={() => setTaskModal(true)} />
      ) : space === "notes" ? (
        <NotesView />
      ) : space === "canvas" ? (
        <CanvasView cards={cards} setCards={setCards} tasks={tasks} onCycleTask={cycleTask} focusCardId={canvasFocus} onFocusHandled={() => setCanvasFocus(null)} />
      ) : (
        <div style={{ display: "grid", gridTemplateColumns: "minmax(0,1fr) 300px", gap: 16, alignItems: "start" }} className="ts-layout">
          <div style={{ background: T.card, borderRadius: 16, border: `1px solid ${T.line}`, padding: 8, overflowX: "auto" }}>
            {calView === "month" ? (
              <MonthView cursor={cursor} blocks={blocks} tasks={tasks} cards={cards} projById={projById} todayKey={todayKey} showCategoryColors={settings.showCategoryColors} onDayClick={(d) => { setCursor(d); setCalView("day"); }} onBlockClick={(b, dk) => setBlockModal({ ...b, _instanceDateKey: dk })} onOpenCanvasCard={openCanvasCard} />
            ) : (
              <div style={{ display: "flex", minWidth: calView === "day" ? "auto" : 680 }}>
                <div style={{ width: 50, flexShrink: 0, marginTop: 36 }}>
                  <div style={{ height: hours.length * HOUR_PX, position: "relative" }}>
                    {hours.map((h, i) => <div key={h} style={{ position: "absolute", top: i * HOUR_PX - 6, right: 6, fontSize: 10.5, color: T.inkSoft }}>{fmtTime(h * 60)}</div>)}
                  </div>
                </div>
                {wd.map((d, i) => (
                  <DayColumn key={toKey(d)} date={d} single={calView === "day"} items={collectDayBlocks(blocks, d)} projById={projById} tasks={tasks} dayStartMin={dayStartMin} dayEndMin={dayEndMin} hoursLen={hours.length} isToday={toKey(d) === todayKey} nowMin={nowMin} last={i === wd.length - 1} showCategoryColors={settings.showCategoryColors}
                    habitLog={habitLog} onHabitToggle={cycleHabit} habitMonthCount={habitMonthCount}
                    onCellClick={(min) => setBlockModal({ dateKey: toKey(d), startMin: min, endMin: Math.min(min + 30, dayEndMin) })} onDrop={(y) => handleDrop(toKey(d), y)} onDragOverCol={(e) => e.preventDefault()}
                    onBlockClick={(b) => setBlockModal({ ...b, _instanceDateKey: toKey(d) })} onBlockDragStart={(b) => (dragRef.current = { type: "block", id: b.id })} minFromY={minFromY} />
                ))}
              </div>
            )}
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
            <Pomodoro tasks={tasks} />
            <Panel title="Proyectos" icon={<Folder size={15} />} action={<button onClick={() => setProjModal(true)} style={addBtn}><Plus size={14} /></button>}>
              {projects.length === 0 && <Empty text="Agrega tu primer proyecto" />}
              {projects.map((p) => {
                const pt = tasks.filter((t) => t.projectId === p.id), done = pt.filter((t) => t.status === "done").length, pct = pt.length ? Math.round((done / pt.length) * 100) : 0;
                return (
                  <div key={p.id} style={{ marginBottom: 12 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 7, marginBottom: 4 }}>
                      <span style={{ width: 10, height: 10, borderRadius: 3, background: p.color, flexShrink: 0 }} />
                      <span style={{ fontSize: 13, fontWeight: 600, flex: 1, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{p.name}</span>
                      <span style={{ fontSize: 11, color: T.inkSoft }}>{done}/{pt.length}</span>
                      <button onClick={() => { if (confirm(`¿Archivar "${p.name}" y sus tareas/bloques?`)) { setProjects((x) => x.filter((q) => q.id !== p.id)); setTasks((x) => x.filter((t) => t.projectId !== p.id)); setBlocks((x) => x.filter((b) => b.projectId !== p.id)); } }} style={{ ...iconBtn, padding: 2 }}><Trash2 size={13} color={T.inkSoft} /></button>
                    </div>
                    <div style={{ height: 6, background: T.creamDeep, borderRadius: 4, overflow: "hidden" }}><div style={{ width: `${pct}%`, height: "100%", background: p.color, borderRadius: 4, transition: "width .3s" }} /></div>
                  </div>
                );
              })}
            </Panel>
            <Panel title="Tareas" icon={<Check size={15} />} action={<button onClick={() => setTaskModal(true)} style={addBtn}><Plus size={14} /></button>}>
              <p style={{ fontSize: 11, color: T.inkSoft, margin: "0 0 10px" }}>Arrastra una tarea al calendario para agendarla 👉</p>
              {(() => {
                const overdue = tasks.filter((t) => t.status !== "done" && t.due && t.due < todayKey);
                if (!overdue.length) return null;
                return (
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", background: hexA("#B5654A", 0.1), border: `1px solid ${hexA("#B5654A", 0.3)}`, borderRadius: 9, padding: "7px 10px", marginBottom: 10 }}>
                    <span style={{ fontSize: 12, fontWeight: 700, color: "#B5654A" }}>Atrasadas · {overdue.length}</span>
                    <button onClick={() => setTasks((x) => x.map((t) => (t.status !== "done" && t.due && t.due < todayKey) ? { ...t, due: todayKey } : t))} style={{ background: "transparent", border: "none", color: "#B5654A", fontSize: 12, fontWeight: 600, cursor: "pointer", fontFamily: "inherit" }}>Reprogramar a hoy</button>
                  </div>
                );
              })()}
              {tasks.length === 0 && <Empty text="Sin tareas todavía" />}
              {tasks.filter((t) => t.status !== "done").map((t) => {
                const proj = projById(t.projectId), assigned = isAssigned(t.id), onCanvas = cards.some((c) => c.kind === "task" && c.taskId === t.id);
                return (
                  <div key={t.id} draggable onDragStart={() => (dragRef.current = { type: "task", id: t.id })} style={{ display: "flex", alignItems: "center", gap: 8, padding: "7px 8px", background: T.cream, border: `1px solid ${T.line}`, borderRadius: 9, marginBottom: 6, cursor: "grab" }}>
                    <button onClick={() => cycleTask(t.id)} style={iconBtn} title="Cambiar estado">{t.status === "todo" ? <Circle size={16} color={T.inkSoft} /> : t.status === "doing" ? <CircleDot size={16} color={PRIORITY[t.priority].color} /> : <CheckCircle2 size={16} color="#8A9A7B" />}</button>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontSize: 13, fontWeight: 500, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{t.title}</div>
                      <div style={{ display: "flex", alignItems: "center", gap: 6, marginTop: 2 }}>
                        {proj && <span style={{ fontSize: 10, color: proj.color, fontWeight: 600 }}>{proj.name}</span>}
                        <Flag size={9} color={PRIORITY[t.priority].color} fill={PRIORITY[t.priority].color} />
                        {assigned && <Calendar size={11} color={T.inkSoft} />}
                        {t.due && <span style={{ fontSize: 10, fontWeight: 600, color: t.due < todayKey ? "#B5654A" : T.inkSoft }}>{fmtShortDate(t.due)}</span>}
                      </div>
                    </div>
                    <button onClick={() => (onCanvas ? openCanvasCard(cards.find((c) => c.kind === "task" && c.taskId === t.id).id) : toggleTaskOnCanvas(t))} title={onCanvas ? "Ver en el canvas" : "Enviar al canvas"} style={{ ...iconBtn, padding: 2 }}><Pin size={13} color={onCanvas ? T.vino : T.inkSoft} fill={onCanvas ? T.vino : "none"} /></button>
                    <button onClick={() => deleteTask(t.id)} style={{ ...iconBtn, padding: 2 }}><X size={13} color={T.inkSoft} /></button>
                  </div>
                );
              })}
              {tasks.some((t) => t.status === "done") && (
                <details style={{ marginTop: 8 }}>
                  <summary style={{ fontSize: 11, color: T.inkSoft, cursor: "pointer" }}>Completadas ({tasks.filter((t) => t.status === "done").length})</summary>
                  {tasks.filter((t) => t.status === "done").map((t) => (
                    <div key={t.id} style={{ display: "flex", alignItems: "center", gap: 8, padding: "5px 8px", fontSize: 12, color: T.inkSoft }}>
                      <button onClick={() => setTasks((x) => x.map((q) => q.id === t.id ? { ...q, status: "todo" } : q))} style={iconBtn}><CheckCircle2 size={15} color="#8A9A7B" /></button>
                      <span style={{ textDecoration: "line-through", flex: 1 }}>{t.title}</span>
                      <button onClick={() => deleteTask(t.id)} style={{ ...iconBtn, padding: 2 }}><X size={13} /></button>
                    </div>
                  ))}
                </details>
              )}
            </Panel>
          </div>
        </div>
      )}

      {blockModal && <BlockModal data={blockModal} projects={projects} tasks={tasks} dayStartMin={dayStartMin} dayEndMin={dayEndMin} onClose={() => setBlockModal(null)} onSave={saveBlock} onDelete={deleteBlock} />}
      {taskModal && <TaskModal projects={projects} onClose={() => setTaskModal(false)} onSave={(t) => { setTasks((x) => [...x, { ...t, id: uid() }]); setTaskModal(false); }} />}
      {projModal && <ProjectModal existing={projects} onClose={() => setProjModal(false)} onSave={(p) => { setProjects((x) => [...x, { ...p, id: uid() }]); setProjModal(false); }} />}
      {settingsOpen && <SettingsModal settings={settings} onClose={() => setSettingsOpen(false)} onSave={(s) => { setSettings(s); setSettingsOpen(false); }} />}
      {protocolOpen && <ProtocolModal onClose={() => setProtocolOpen(false)} />}

      <button onClick={() => setProtocolOpen(true)} title="Protocolo ante antojo / urgencia" style={{ position: "fixed", bottom: 18, right: 18, zIndex: 40, width: 52, height: 52, borderRadius: "50%", border: "none", background: "#993C1D", color: "#fff", cursor: "pointer", boxShadow: "0 6px 20px rgba(153,60,29,.45)", display: "flex", alignItems: "center", justifyContent: "center" }}>
        <Flag size={20} />
      </button>

      <style>{`.ts-cell:hover{background:${T.cream}55;} @media(max-width:760px){.ts-layout{grid-template-columns:1fr !important;}}`}</style>
    </div>
  );
}

// ---------- Canvas (d3 zoom/pan infinite board) ----------
// kinds soportados: text (default) · checklist · image · link · task (vinculada a una tarea real)
const KIND_DEFS = [
  { kind: "text", label: "Texto", Icon: Plus },
  { kind: "checklist", label: "Checklist", Icon: ListChecks },
  { kind: "image", label: "Imagen", Icon: ImageIcon },
  { kind: "link", label: "Link", Icon: Link2 },
];
function CanvasView({ cards, setCards, tasks, onCycleTask, focusCardId, onFocusHandled }) {
  const [tf, setTf] = useState({ x: 0, y: 0, k: 1 });
  const [pinEditing, setPinEditing] = useState(null);
  const viewportRef = useRef(null);
  const zoomRef = useRef(null);
  const dragRef = useRef(null);
  const kRef = useRef(1);
  kRef.current = tf.k;

  useEffect(() => {
    if (!viewportRef.current) return;
    const vp = d3.select(viewportRef.current);
    const zoom = d3.zoom().scaleExtent([0.3, 2.5])
      .filter((event) => event.type === "wheel" ? true : !(event.target.closest && event.target.closest("[data-card]")))
      .on("zoom", (event) => setTf({ x: event.transform.x, y: event.transform.y, k: event.transform.k }));
    vp.call(zoom).on("dblclick.zoom", null);
    zoomRef.current = zoom;
    return () => vp.on(".zoom", null);
  }, []);

  useEffect(() => {
    let raf = null, pending = null;
    const flush = () => { raf = null; if (!pending) return; const { id, x, y } = pending; pending = null; setCards((cs) => cs.map((c) => c.id === id ? { ...c, x, y } : c)); };
    const move = (e) => { const d = dragRef.current; if (!d) return; const k = kRef.current; pending = { id: d.id, x: d.ox + (e.clientX - d.sx) / k, y: d.oy + (e.clientY - d.sy) / k }; if (raf == null) raf = requestAnimationFrame(flush); };
    const up = () => { dragRef.current = null; };
    window.addEventListener("pointermove", move); window.addEventListener("pointerup", up);
    return () => { window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", up); if (raf != null) cancelAnimationFrame(raf); };
  }, []);

  // Cuando el calendario pide "abrir esta tile en el canvas", centramos la vista sobre ella.
  useEffect(() => {
    if (!focusCardId) return;
    const c = cards.find((x) => x.id === focusCardId);
    if (c && viewportRef.current && zoomRef.current) {
      const r = viewportRef.current.getBoundingClientRect();
      const target = d3.zoomIdentity.translate(r.width / 2 - (c.x + 96), r.height / 2 - (c.y + 40)).scale(1);
      d3.select(viewportRef.current).transition().duration(420).call(zoomRef.current.transform, target);
    }
    onFocusHandled && onFocusHandled();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusCardId]);

  const addCard = (x, y, kind = "text") => setCards((cs) => [...cs, { id: uid(), x, y, kind, dateKey: null, color: CARD_COLORS[cs.length % CARD_COLORS.length], ...cardDefaults(kind) }]);
  const addCentered = (kind = "text") => { const r = viewportRef.current.getBoundingClientRect(); addCard((r.width / 2 - tf.x) / tf.k - 96, (150 - tf.y) / tf.k, kind); };
  const upd = (id, patch) => setCards((cs) => cs.map((c) => c.id === id ? { ...c, ...patch } : c));
  const del = (id) => setCards((cs) => cs.filter((c) => c.id !== id));
  const cycleColor = (c) => { const i = CARD_COLORS.indexOf(c.color); upd(c.id, { color: CARD_COLORS[(i + 1) % CARD_COLORS.length] }); };
  const onDouble = (e) => { if (e.target.closest && e.target.closest("[data-card]")) return; const r = viewportRef.current.getBoundingClientRect(); addCard((e.clientX - r.left - tf.x) / tf.k, (e.clientY - r.top - tf.y) / tf.k); };
  const zoomBy = (f) => d3.select(viewportRef.current).transition().duration(180).call(zoomRef.current.scaleBy, f);
  const reset = () => d3.select(viewportRef.current).transition().duration(220).call(zoomRef.current.transform, d3.zoomIdentity);

  const renderBody = (c) => {
    const kind = c.kind || "text";
    if (kind === "checklist") {
      const items = c.items || [];
      const updItem = (idx, patch) => upd(c.id, { items: items.map((it, i) => i === idx ? { ...it, ...patch } : it) });
      const addItem = () => upd(c.id, { items: [...items, { text: "", done: false }] });
      const removeItem = (idx) => upd(c.id, { items: items.length > 1 ? items.filter((_, i) => i !== idx) : items });
      return (
        <div>
          {items.map((it, idx) => (
            <div key={idx} style={{ display: "flex", alignItems: "center", gap: 6, padding: "2px 0" }}>
              <button onClick={() => updItem(idx, { done: !it.done })} style={{ ...iconBtn, padding: 0 }}>{it.done ? <CheckCircle2 size={14} color="#8A9A7B" /> : <Circle size={14} color={T.inkSoft} />}</button>
              <input value={it.text} onChange={(e) => updItem(idx, { text: e.target.value })} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addItem(); } }} placeholder="Pendiente" style={{ flex: 1, border: "none", background: "transparent", outline: "none", fontSize: 12.5, fontFamily: "inherit", color: it.done ? T.inkSoft : T.ink, textDecoration: it.done ? "line-through" : "none" }} />
              {items.length > 1 && <button onClick={() => removeItem(idx)} style={{ ...iconBtn, padding: 0 }}><X size={10} color={T.inkSoft} /></button>}
            </div>
          ))}
          <button onClick={addItem} style={{ display: "flex", alignItems: "center", gap: 4, marginTop: 4, background: "transparent", border: "none", color: T.inkSoft, fontSize: 11, cursor: "pointer", fontFamily: "inherit" }}><Plus size={11} />ítem</button>
        </div>
      );
    }
    if (kind === "image") {
      return (
        <div>
          <input value={c.url || ""} onChange={(e) => upd(c.id, { url: e.target.value })} placeholder="URL de la imagen" style={{ width: "100%", border: "none", background: "transparent", outline: "none", fontSize: 11.5, color: T.inkSoft, fontFamily: "inherit" }} />
          {c.url && <img src={c.url} alt="" style={{ width: "100%", borderRadius: 8, marginTop: 6, display: "block" }} onError={(e) => { e.target.style.display = "none"; }} />}
          <input value={c.caption || ""} onChange={(e) => upd(c.id, { caption: e.target.value })} placeholder="Descripción (opcional)" style={{ width: "100%", border: "none", background: "transparent", outline: "none", fontSize: 12, color: T.ink, fontFamily: "inherit", marginTop: 4 }} />
        </div>
      );
    }
    if (kind === "link") {
      return (
        <div>
          <input value={c.url || ""} onChange={(e) => upd(c.id, { url: e.target.value })} placeholder="https://…" style={{ width: "100%", border: "none", background: "transparent", outline: "none", fontSize: 12.5, color: T.ink, fontFamily: "inherit" }} />
          <input value={c.title || ""} onChange={(e) => upd(c.id, { title: e.target.value })} placeholder="Título (opcional)" style={{ width: "100%", border: "none", background: "transparent", outline: "none", fontSize: 11.5, color: T.inkSoft, fontFamily: "inherit", marginTop: 2 }} />
          {c.url && <a href={c.url} target="_blank" rel="noreferrer" style={{ display: "inline-flex", alignItems: "center", gap: 4, fontSize: 11, color: T.vino, fontWeight: 600, marginTop: 5, textDecoration: "none" }}><Link2 size={11} />Abrir</a>}
        </div>
      );
    }
    if (kind === "task") {
      const t = tasks.find((x) => x.id === c.taskId);
      if (!t) return <div style={{ fontSize: 12, color: T.inkSoft, fontStyle: "italic" }}>Tarea eliminada</div>;
      return (
        <div style={{ display: "flex", alignItems: "flex-start", gap: 6 }}>
          <button onClick={() => onCycleTask(t.id)} style={{ ...iconBtn, padding: 0, marginTop: 1 }}>{t.status === "todo" ? <Circle size={15} color={T.inkSoft} /> : t.status === "doing" ? <CircleDot size={15} color={PRIORITY[t.priority].color} /> : <CheckCircle2 size={15} color="#8A9A7B" />}</button>
          <span style={{ fontSize: 13, fontWeight: 600, lineHeight: 1.3, textDecoration: t.status === "done" ? "line-through" : "none", color: t.status === "done" ? T.inkSoft : T.ink }}>{t.title}</span>
        </div>
      );
    }
    return <AutoTextarea value={c.text || ""} onChange={(e) => upd(c.id, { text: e.target.value })} placeholder="Escribe…" style={{ width: "100%", border: "none", background: "transparent", outline: "none", fontSize: 13, color: T.ink, fontFamily: "inherit", lineHeight: 1.45, resize: "none", overflow: "hidden", minHeight: 44 }} />;
  };

  return (
    <div style={{ background: T.card, borderRadius: 16, border: `1px solid ${T.line}`, overflow: "hidden" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 10, padding: 12, borderBottom: `1px solid ${T.line}`, flexWrap: "wrap" }}>
        <div style={{ display: "flex", gap: 5, flexWrap: "wrap" }}>
          {KIND_DEFS.map(({ kind, label, Icon }) => (
            <button key={kind} onClick={() => addCentered(kind)} style={{ ...btnGhost, display: "flex", alignItems: "center", gap: 5, padding: "7px 11px", fontSize: 12 }}><Icon size={13} />{label}</button>
          ))}
        </div>
        <span style={{ fontSize: 11.5, color: T.inkSoft }}>Doble click agrega texto · el pin 📌 la ancla a una fecha del calendario</span>
        <div style={{ marginLeft: "auto", display: "flex", alignItems: "center", gap: 4, background: T.cream, border: `1px solid ${T.line}`, borderRadius: 10, padding: 2 }}>
          <button onClick={() => zoomBy(0.8)} style={iconBtn}><ZoomOut size={16} /></button>
          <span style={{ fontSize: 12, fontWeight: 600, minWidth: 42, textAlign: "center", color: T.inkSoft }}>{Math.round(tf.k * 100)}%</span>
          <button onClick={() => zoomBy(1.25)} style={iconBtn}><ZoomIn size={16} /></button>
          <button onClick={reset} style={iconBtn} title="Restablecer vista"><Maximize size={15} /></button>
        </div>
      </div>
      <div ref={viewportRef} onDoubleClick={onDouble} style={{ height: 580, overflow: "hidden", position: "relative", cursor: "grab", background: T.cream, touchAction: "none" }}>
        <div style={{ position: "absolute", top: 0, left: 0, width: WORLD, height: WORLD, transformOrigin: "0 0", transform: `translate(${tf.x}px, ${tf.y}px) scale(${tf.k})`, backgroundImage: `radial-gradient(${T.line} 1.2px, transparent 1.2px)`, backgroundSize: "22px 22px" }}>
          {cards.map((c) => (
            <div key={c.id} data-card style={{ position: "absolute", left: c.x, top: c.y, width: 192, background: hexA(c.color, 0.16), border: `1px solid ${hexA(c.color, 0.55)}`, borderRadius: 10, boxShadow: "0 4px 14px rgba(0,0,0,.12)" }}>
              <div onPointerDown={(e) => { e.stopPropagation(); dragRef.current = { id: c.id, sx: e.clientX, sy: e.clientY, ox: c.x, oy: c.y }; }} style={{ height: 24, cursor: "grab", display: "flex", alignItems: "center", justifyContent: "space-between", padding: "0 6px", touchAction: "none", borderBottom: `1px solid ${hexA(c.color, 0.25)}` }}>
                <button onPointerDown={(e) => e.stopPropagation()} onClick={() => cycleColor(c)} title="Color" style={{ ...iconBtn, padding: 0 }}><span style={{ width: 12, height: 12, borderRadius: "50%", background: c.color, display: "block" }} /></button>
                <button onPointerDown={(e) => e.stopPropagation()} onClick={() => setPinEditing((p) => (p === c.id ? null : c.id))} title="Anclar a una fecha" style={{ ...iconBtn, padding: 0 }}><Pin size={12} color={c.dateKey ? T.vino : T.inkSoft} fill={c.dateKey ? T.vino : "none"} /></button>
                <button onPointerDown={(e) => e.stopPropagation()} onClick={() => del(c.id)} style={{ ...iconBtn, padding: 0 }}><X size={13} color={T.inkSoft} /></button>
              </div>
              {pinEditing === c.id && (
                <div onPointerDown={(e) => e.stopPropagation()} style={{ display: "flex", alignItems: "center", gap: 4, padding: "5px 8px", borderBottom: `1px solid ${hexA(c.color, 0.25)}` }}>
                  <input type="date" value={c.dateKey || ""} onChange={(e) => upd(c.id, { dateKey: e.target.value || null })} style={{ ...inputS, padding: "3px 6px", fontSize: 11, flex: 1 }} />
                  {c.dateKey && <button onClick={() => upd(c.id, { dateKey: null })} title="Quitar ancla" style={{ ...iconBtn, padding: 0 }}><X size={12} color={T.inkSoft} /></button>}
                  <button onClick={() => setPinEditing(null)} title="Listo" style={{ ...iconBtn, padding: 0 }}><Check size={13} color={T.vino} /></button>
                </div>
              )}
              {c.dateKey && pinEditing !== c.id && (
                <div onPointerDown={(e) => e.stopPropagation()} onClick={() => setPinEditing(c.id)} style={{ display: "flex", alignItems: "center", gap: 3, fontSize: 10, color: T.vino, fontWeight: 600, padding: "3px 9px", cursor: "pointer", borderBottom: `1px solid ${hexA(c.color, 0.2)}` }}><Pin size={9} fill={T.vino} />{fmtShortDate(c.dateKey)}</div>
              )}
              <div style={{ padding: "6px 9px 9px" }}>
                {renderBody(c)}
              </div>
            </div>
          ))}
          {cards.length === 0 && <div style={{ position: "absolute", top: 60, left: 60, color: T.inkSoft, fontSize: 14, fontStyle: "italic" }}>Lienzo vacío — agrega tu primera nota ✦</div>}
        </div>
      </div>
    </div>
  );
}

// ---------- Pomodoro ----------
function Pomodoro({ tasks }) {
  const WORK = 25 * 60, BREAK = 5 * 60;
  const [mode, setMode] = useState("work");
  const [left, setLeft] = useState(WORK);
  const [running, setRunning] = useState(false);
  const [done, setDone] = useState(0);
  const [focus, setFocus] = useState("");
  useEffect(() => { if (!running) return; const id = setInterval(() => setLeft((l) => Math.max(0, l - 1)), 1000); return () => clearInterval(id); }, [running]);
  useEffect(() => { if (left !== 0) return; setRunning(false); if (mode === "work") { setDone((d) => d + 1); setMode("break"); setLeft(BREAK); } else { setMode("work"); setLeft(WORK); } }, [left]);
  const total = mode === "work" ? WORK : BREAK, pct = 1 - left / total, R = 32, C = 2 * Math.PI * R;
  const color = mode === "work" ? T.vino : "#8A9A7B";
  const focusTask = tasks.find((t) => t.id === focus && t.status !== "done");
  const active = tasks.filter((t) => t.status !== "done");
  return (
    <div style={{ background: T.card, borderRadius: 16, border: `1px solid ${T.line}`, padding: 14 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 7, marginBottom: 12 }}>
        <span style={{ color: T.vino }}><Timer size={15} /></span><h2 style={{ fontSize: 14, fontWeight: 700, margin: 0, flex: 1 }}>Enfoque</h2><span style={{ fontSize: 11, color: T.inkSoft }}>🍅 ×{done}</span>
      </div>
      <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
        <div style={{ position: "relative", width: 80, height: 80, flexShrink: 0 }}>
          <svg width="80" height="80" style={{ transform: "rotate(-90deg)" }}>
            <circle cx="40" cy="40" r={R} fill="none" stroke={T.creamDeep} strokeWidth="6" />
            <circle cx="40" cy="40" r={R} fill="none" stroke={color} strokeWidth="6" strokeLinecap="round" strokeDasharray={C} strokeDashoffset={C * (1 - pct)} style={{ transition: "stroke-dashoffset .9s linear" }} />
          </svg>
          <div style={{ position: "absolute", inset: 0, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center" }}>
            <span style={{ fontSize: 17, fontWeight: 700, letterSpacing: -0.5 }}>{pad(Math.floor(left / 60))}:{pad(left % 60)}</span>
            <span style={{ fontSize: 9, color: T.inkSoft, textTransform: "uppercase", letterSpacing: 0.5 }}>{mode === "work" ? "Trabajo" : "Descanso"}</span>
          </div>
        </div>
        <div style={{ flex: 1 }}>
          <button onClick={() => setRunning((r) => !r)} style={{ ...btnPrimary, width: "100%", padding: "8px 0", display: "flex", alignItems: "center", justifyContent: "center", gap: 5, background: color, marginBottom: 8 }}>{running ? <Pause size={15} /> : <Play size={15} />}{running ? "Pausa" : "Iniciar"}</button>
          <div style={{ display: "flex", gap: 6 }}>
            <button onClick={() => { setRunning(false); setLeft(total); }} style={{ ...btnGhost, flex: 1, padding: "6px 0", display: "flex", alignItems: "center", justifyContent: "center", gap: 4, fontSize: 12 }}><RotateCcw size={13} />Reset</button>
            <button onClick={() => { setRunning(false); if (mode === "work") { setMode("break"); setLeft(BREAK); } else { setMode("work"); setLeft(WORK); } }} style={{ ...btnGhost, flex: 1, padding: "6px 0", display: "flex", alignItems: "center", justifyContent: "center", gap: 4, fontSize: 12 }}><SkipForward size={13} />Saltar</button>
          </div>
        </div>
      </div>
      <select value={focus} onChange={(e) => setFocus(e.target.value)} style={{ ...inputS, marginTop: 10, fontSize: 12.5, padding: "7px 9px" }}>
        <option value="">¿En qué te enfocas? (opcional)</option>{active.map((t) => <option key={t.id} value={t.id}>{t.title}</option>)}
      </select>
      {focusTask && <div style={{ fontSize: 11.5, color: T.vino, fontWeight: 600, marginTop: 6, textAlign: "center" }}>● {focusTask.title}</div>}
    </div>
  );
}

// ---------- Month View ----------
function MonthView({ cursor, blocks, tasks, cards, projById, todayKey, showCategoryColors, onDayClick, onBlockClick, onOpenCanvasCard }) {
  const first = new Date(cursor.getFullYear(), cursor.getMonth(), 1), start = getMonday(first);
  const cells = Array.from({ length: 42 }, (_, i) => addDays(start, i)), month = cursor.getMonth();
  return (
    <div style={{ minWidth: 640 }}>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(7,1fr)" }}>{DAYS.map((d) => <div key={d} style={{ textAlign: "center", fontSize: 11, fontWeight: 600, color: T.inkSoft, textTransform: "uppercase", letterSpacing: 0.5, padding: "4px 0" }}>{d}</div>)}</div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(7,1fr)", gridAutoRows: "minmax(86px,1fr)", border: `1px solid ${T.creamDeep}`, borderRadius: 10, overflow: "hidden" }}>
        {cells.map((d, i) => {
          const dk = toKey(d), inMonth = d.getMonth() === month, isToday = dk === todayKey;
          const items = [
            ...collectDayBlocks(blocks, d).map((x) => ({ kind: "block", b: x.block })),
            ...tasks.filter((t) => t.due === dk).map((t) => ({ kind: "task", t })),
            ...cards.filter((c) => c.dateKey === dk).map((c) => ({ kind: "note", c })),
          ];
          const shown = items.slice(0, 3), extra = items.length - shown.length;
          return (
            <div key={i} onClick={() => onDayClick(d)} style={{ borderRight: (i % 7 !== 6) ? `1px solid ${T.creamDeep}` : "none", borderBottom: i < 35 ? `1px solid ${T.creamDeep}` : "none", padding: 5, cursor: "pointer", background: inMonth ? T.card : T.creamDeep, minHeight: 86, opacity: inMonth ? 1 : 0.55 }}>
              <div style={{ textAlign: "right", marginBottom: 3 }}><span style={{ fontSize: 12, fontWeight: 700, color: isToday ? "#fff" : T.ink, background: isToday ? T.vino : "transparent", borderRadius: 6, padding: isToday ? "1px 5px" : 0 }}>{d.getDate()}</span></div>
              {shown.map((it, k) => {
                if (it.kind === "block") { const proj = projById(it.b.projectId), cat = it.b.category ? CATEGORIES[it.b.category] : null, c = (showCategoryColors && cat) ? cat.color : (proj ? proj.color : "#999"); return <div key={k} onClick={(e) => { e.stopPropagation(); onBlockClick(it.b, dk); }} style={{ display: "flex", alignItems: "center", gap: 3, background: hexA(c, 0.16), borderLeft: `2px solid ${c}`, borderRadius: 4, padding: "1px 4px", marginBottom: 2, fontSize: 10, fontWeight: 600, color: T.ink, overflow: "hidden", whiteSpace: "nowrap", textOverflow: "ellipsis" }}>{it.b.recurring && <Repeat size={8} color={c} />}{showCategoryColors && cat && <CatIcon name={cat.icon} size={9} color={c} />}{it.b.title}</div>; }
                if (it.kind === "note") { return <div key={k} onClick={(e) => { e.stopPropagation(); onOpenCanvasCard(it.c.id); }} style={{ display: "flex", alignItems: "center", gap: 3, background: hexA(it.c.color, 0.16), borderLeft: `2px solid ${it.c.color}`, borderRadius: 4, padding: "1px 4px", marginBottom: 2, fontSize: 10, fontWeight: 600, color: T.ink, overflow: "hidden", whiteSpace: "nowrap", textOverflow: "ellipsis" }}><Pin size={8} color={it.c.color} />{cardLabel(it.c, tasks)}</div>; }
                const proj = projById(it.t.projectId), c = proj ? proj.color : T.inkSoft;
                return <div key={k} style={{ display: "flex", alignItems: "center", gap: 4, padding: "1px 4px", marginBottom: 2, fontSize: 10, color: T.inkSoft, overflow: "hidden", whiteSpace: "nowrap", textOverflow: "ellipsis" }}><span style={{ width: 6, height: 6, borderRadius: "50%", border: `1.5px solid ${c}`, flexShrink: 0 }} />{it.t.title}</div>;
              })}
              {extra > 0 && <div style={{ fontSize: 9.5, color: T.inkSoft, fontWeight: 600, paddingLeft: 4 }}>+{extra} más</div>}
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ---------- Table View ----------
function TableView({ tasks, projById, todayKey, onToggle, onDelete, onAdd }) {
  const [filter, setFilter] = useState("todas");
  const [sortBy, setSortBy] = useState("due");
  const [dir, setDir] = useState("asc");
  const [colorBy, setColorBy] = useState("proyecto");
  const sortClick = (key) => { if (sortBy === key) setDir((d) => (d === "asc" ? "desc" : "asc")); else { setSortBy(key); setDir("asc"); } };
  let rows = tasks.filter((t) => filter === "todas" ? true : filter === "todo" ? t.status !== "done" : t.status === "done");
  rows = [...rows].sort((a, b) => { let r = 0; if (sortBy === "title") r = a.title.localeCompare(b.title); else if (sortBy === "priority") r = PRIORITY[a.priority].rank - PRIORITY[b.priority].rank; else if (sortBy === "project") r = (projById(a.projectId)?.name || "").localeCompare(projById(b.projectId)?.name || ""); else if (sortBy === "due") r = (a.due || "9999").localeCompare(b.due || "9999"); return dir === "asc" ? r : -r; });
  const Th = ({ k, children, w }) => <th onClick={() => sortClick(k)} style={{ textAlign: "left", padding: "10px 12px", fontSize: 11.5, fontWeight: 700, color: T.inkSoft, textTransform: "uppercase", letterSpacing: 0.4, cursor: "pointer", whiteSpace: "nowrap", width: w }}><span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>{children}<ArrowUpDown size={11} color={sortBy === k ? T.vino : T.line} /></span></th>;
  const seg = (val, set, opts) => <div style={{ display: "flex", background: T.creamDeep, borderRadius: 9, padding: 2 }}>{opts.map(([v, l]) => <button key={v} onClick={() => set(v)} style={{ border: "none", borderRadius: 7, padding: "5px 10px", fontSize: 12, fontWeight: 600, cursor: "pointer", background: val === v ? T.card : "transparent", color: val === v ? T.vino : T.inkSoft }}>{l}</button>)}</div>;
  return (
    <div style={{ background: T.card, borderRadius: 16, border: `1px solid ${T.line}`, overflow: "hidden" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 10, padding: 12, borderBottom: `1px solid ${T.line}`, flexWrap: "wrap" }}>
        {seg(filter, setFilter, [["todas", "Todas"], ["todo", "Por hacer"], ["done", "Hechas"]])}
        <div style={{ display: "flex", alignItems: "center", gap: 6 }}><span style={{ fontSize: 11.5, color: T.inkSoft, fontWeight: 600 }}>Color por</span>{seg(colorBy, setColorBy, [["proyecto", "Proyecto"], ["prioridad", "Prioridad"]])}</div>
        <button onClick={onAdd} style={{ ...btnPrimary, marginLeft: "auto", display: "flex", alignItems: "center", gap: 5, padding: "8px 14px" }}><Plus size={15} />Nueva</button>
      </div>
      <div style={{ overflowX: "auto" }}>
        <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 560 }}>
          <thead><tr style={{ borderBottom: `1px solid ${T.line}` }}><th style={{ width: 38 }} /><Th k="title">Nombre</Th><Th k="project" w={150}>Proyecto</Th><Th k="priority" w={110}>Prioridad</Th><Th k="due" w={120}>Fecha límite</Th><th style={{ width: 38 }} /></tr></thead>
          <tbody>
            {rows.length === 0 && <tr><td colSpan={6} style={{ padding: 24, textAlign: "center", color: T.inkSoft, fontStyle: "italic", fontSize: 13 }}>Sin tareas aquí</td></tr>}
            {rows.map((t) => {
              const proj = projById(t.projectId), accent = colorBy === "proyecto" ? (proj?.color || T.line) : PRIORITY[t.priority].color, overdue = t.due && t.due < todayKey && t.status !== "done";
              return (
                <tr key={t.id} style={{ borderBottom: `1px solid ${T.creamDeep}`, borderLeft: `3px solid ${accent}` }}>
                  <td style={{ padding: "9px 8px 9px 10px" }}><button onClick={() => onToggle(t.id)} style={iconBtn}>{t.status === "todo" ? <Circle size={17} color={T.inkSoft} /> : t.status === "doing" ? <CircleDot size={17} color={PRIORITY[t.priority].color} /> : <CheckCircle2 size={17} color="#8A9A7B" />}</button></td>
                  <td style={{ padding: "9px 12px", fontSize: 13.5, fontWeight: 500, textDecoration: t.status === "done" ? "line-through" : "none", color: t.status === "done" ? T.inkSoft : T.ink }}>{t.title}</td>
                  <td style={{ padding: "9px 12px", fontSize: 12.5 }}>{proj && <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}><span style={{ width: 9, height: 9, borderRadius: 3, background: proj.color }} />{proj.name}</span>}</td>
                  <td style={{ padding: "9px 12px" }}><span style={{ display: "inline-flex", alignItems: "center", gap: 5, fontSize: 12, fontWeight: 600, color: PRIORITY[t.priority].color }}><Flag size={11} fill={PRIORITY[t.priority].color} />{PRIORITY[t.priority].label}</span></td>
                  <td style={{ padding: "9px 12px", fontSize: 12.5, fontWeight: 600, color: overdue ? "#B5654A" : T.inkSoft }}>{t.due ? fmtShortDate(t.due) : "—"}</td>
                  <td style={{ padding: "9px 8px" }}><button onClick={() => onDelete(t.id)} style={{ ...iconBtn, padding: 2 }}><Trash2 size={14} color={T.inkSoft} /></button></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// ---------- Notes ----------
const NOTES_KEY = "tu-semana-notes-v1";
const newBlock = (type = "text") => { const id = uid(); if (type === "bullet" || type === "number") return { id, type, items: [""] }; if (type === "check") return { id, type, items: [{ text: "", done: false }] }; if (type === "divider") return { id, type }; return { id, type, text: "" }; };
const CMDS = [
  { type: "text", label: "Texto", glyph: "T", group: "Básico" }, { type: "heading", label: "Título", glyph: "H", group: "Básico" },
  { type: "quote", label: "Cita", glyph: "❝", group: "Básico" }, { type: "callout", label: "Destacado", glyph: "★", group: "Básico" },
  { type: "bullet", label: "Lista con viñetas", glyph: "•", group: "Listas" }, { type: "number", label: "Lista numerada", glyph: "1.", group: "Listas" },
  { type: "check", label: "Lista de verificación", glyph: "☑", group: "Listas" }, { type: "code", label: "Código", glyph: "</>", group: "Otros" },
  { type: "divider", label: "Divisor", glyph: "—", group: "Otros" },
];
function AutoTextarea({ value, fk, style, onChange, onKeyDown, placeholder }) {
  const ref = useRef(null);
  useEffect(() => { const el = ref.current; if (el) { el.style.height = "auto"; el.style.height = el.scrollHeight + "px"; } });
  return <textarea ref={ref} data-fk={fk} value={value} onChange={onChange} onKeyDown={onKeyDown} placeholder={placeholder} rows={1} style={style} />;
}
function NotesView() {
  const [title, setTitle] = useState("");
  const [blocks, setBlocks] = useState(null);
  const [slash, setSlash] = useState(null);
  const [pendingFocus, setPendingFocus] = useState(null);
  const wrapRef = useRef(null);
  useEffect(() => { (async () => { try { const r = await window.storage.get(NOTES_KEY); if (r && r.value) { const d = JSON.parse(r.value); setTitle(d.title || ""); setBlocks(d.blocks && d.blocks.length ? d.blocks : [newBlock("text")]); } else setBlocks([newBlock("text")]); } catch { setBlocks([newBlock("text")]); } })(); }, []);
  useDebouncedSave(blocks !== null, NOTES_KEY, { title, blocks });
  useEffect(() => { if (!pendingFocus) return; const el = wrapRef.current?.querySelector(`[data-fk="${pendingFocus}"]`); if (el) { el.focus(); if (el.setSelectionRange) { const v = el.value ?? ""; try { el.setSelectionRange(v.length, v.length); } catch {} } } setPendingFocus(null); }, [pendingFocus, blocks]);

  if (blocks === null) return <div style={{ background: T.card, borderRadius: 16, border: `1px solid ${T.line}`, padding: 30, textAlign: "center", color: T.inkSoft }}>Cargando notas…</div>;

  const filtered = slash ? CMDS.filter((c) => c.label.toLowerCase().includes(slash.query.toLowerCase())) : [];
  const updText = (id, v) => { setBlocks((bs) => bs.map((b) => (b.id === id ? { ...b, text: v } : b))); if (v.startsWith("/") && !v.includes(" ") && !v.includes("\n")) setSlash({ id, query: v.slice(1) }); else if (slash && slash.id === id) setSlash(null); };
  const convert = (id, type) => { setSlash(null); setBlocks((bs) => { const i = bs.findIndex((b) => b.id === id); if (i < 0) return bs; const nb = newBlock(type); nb.id = id; const arr = [...bs]; arr[i] = nb; if (type === "divider") { const t = newBlock("text"); arr.splice(i + 1, 0, t); setPendingFocus(t.id); } else if (type === "bullet" || type === "number" || type === "check") setPendingFocus(`${id}:0`); else setPendingFocus(id); return arr; }); };
  const addTextAfter = (index) => setBlocks((bs) => { const t = newBlock("text"); const arr = [...bs]; arr.splice(index + 1, 0, t); setPendingFocus(t.id); return arr; });
  const removeBlock = (id, index) => setBlocks((bs) => { if (bs.length <= 1) { const t = newBlock("text"); setPendingFocus(t.id); return [t]; } const prev = bs[index - 1]; const arr = bs.filter((b) => b.id !== id); if (prev) { if (prev.type === "bullet" || prev.type === "number" || prev.type === "check") setPendingFocus(`${prev.id}:${prev.items.length - 1}`); else if (prev.type !== "divider") setPendingFocus(prev.id); } return arr; });
  const itemText = (b, idx) => (b.type === "check" ? b.items[idx].text : b.items[idx]);
  const updItem = (id, idx, v) => setBlocks((bs) => bs.map((b) => b.id !== id ? b : { ...b, items: b.items.map((x, i) => i === idx ? (b.type === "check" ? { ...x, text: v } : v) : x) }));
  const toggleCheck = (id, idx) => setBlocks((bs) => bs.map((b) => b.id !== id ? b : { ...b, items: b.items.map((x, i) => i === idx ? { ...x, done: !x.done } : x) }));
  const listEnter = (block, idx) => {
    const empty = itemText(block, idx) === "";
    if (empty && idx === block.items.length - 1) setBlocks((bs) => { const i = bs.findIndex((b) => b.id === block.id); if (i < 0) return bs; const arr = [...bs]; const items = [...arr[i].items]; items.splice(idx, 1); if (items.length === 0) { const t = newBlock("text"); t.id = block.id; arr[i] = t; setPendingFocus(t.id); } else { arr[i] = { ...arr[i], items }; const t = newBlock("text"); arr.splice(i + 1, 0, t); setPendingFocus(t.id); } return arr; });
    else { setBlocks((bs) => bs.map((b) => { if (b.id !== block.id) return b; const items = [...b.items]; items.splice(idx + 1, 0, b.type === "check" ? { text: "", done: false } : ""); return { ...b, items }; })); setPendingFocus(`${block.id}:${idx + 1}`); }
  };
  const listBackspace = (block, idx) => setBlocks((bs) => { const i = bs.findIndex((b) => b.id === block.id); if (i < 0) return bs; const arr = [...bs]; const items = [...arr[i].items]; items.splice(idx, 1); if (items.length === 0) { const t = newBlock("text"); t.id = block.id; arr[i] = t; setPendingFocus(t.id); } else { arr[i] = { ...arr[i], items }; setPendingFocus(`${block.id}:${Math.max(0, idx - 1)}`); } return arr; });
  const kd = (e, block, index) => { if (slash && slash.id === block.id) { if (e.key === "Enter") { e.preventDefault(); if (filtered[0]) convert(block.id, filtered[0].type); return; } if (e.key === "Escape") { e.preventDefault(); setSlash(null); return; } return; } if (e.key === "Enter" && !e.shiftKey && block.type !== "code") { e.preventDefault(); addTextAfter(index); } else if (e.key === "Backspace" && (block.text || "") === "") { e.preventDefault(); removeBlock(block.id, index); } };
  const listKey = (e, block, idx) => { if (e.key === "Enter") { e.preventDefault(); listEnter(block, idx); } else if (e.key === "Backspace" && itemText(block, idx) === "") { e.preventDefault(); listBackspace(block, idx); } };

  const baseTA = { width: "100%", border: "none", background: "transparent", outline: "none", fontFamily: "inherit", fontSize: 15, lineHeight: 1.55, color: T.ink, resize: "none", overflow: "hidden", padding: "2px 0" };
  const itemInput = { flex: 1, border: "none", background: "transparent", outline: "none", fontSize: 14.5, color: T.ink, fontFamily: "inherit", lineHeight: 1.6, padding: 0 };
  const menu = (id) => {
    if (!slash || slash.id !== id) return null;
    return (
      <div style={{ position: "absolute", top: "100%", left: 0, zIndex: 20, marginTop: 2, background: T.card, border: `1px solid ${T.line}`, borderRadius: 12, boxShadow: "0 12px 40px rgba(0,0,0,.15)", width: 270, padding: 6, maxHeight: 300, overflowY: "auto" }}>
        {filtered.length === 0 && <div style={{ padding: 10, fontSize: 12, color: T.inkSoft }}>Sin comandos</div>}
        {["Básico", "Listas", "Otros"].map((g) => { const items = filtered.filter((c) => c.group === g); if (!items.length) return null; return (
          <div key={g}>
            <div style={{ fontSize: 10, fontWeight: 700, color: T.inkSoft, textTransform: "uppercase", letterSpacing: 0.5, padding: "6px 8px 3px" }}>{g}</div>
            {items.map((c) => <button key={c.type} onMouseDown={(e) => { e.preventDefault(); convert(id, c.type); }} onMouseEnter={(e) => (e.currentTarget.style.background = T.cream)} onMouseLeave={(e) => (e.currentTarget.style.background = "transparent")} style={{ display: "flex", alignItems: "center", gap: 10, width: "100%", padding: "7px 8px", border: "none", background: "transparent", borderRadius: 8, cursor: "pointer", textAlign: "left", fontFamily: "inherit" }}><span style={{ width: 26, height: 26, borderRadius: 7, background: T.creamDeep, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 12, fontWeight: 700, color: T.vino, flexShrink: 0 }}>{c.glyph}</span><span style={{ fontSize: 13, fontWeight: 500 }}>{c.label}</span></button>)}
          </div>
        ); })}
      </div>
    );
  };
  const body = (block, index) => {
    switch (block.type) {
      case "heading": return <AutoTextarea fk={block.id} value={block.text} placeholder="Título" onChange={(e) => updText(block.id, e.target.value)} onKeyDown={(e) => kd(e, block, index)} style={{ ...baseTA, fontSize: 21, fontWeight: 700, lineHeight: 1.3 }} />;
      case "quote": return <div style={{ borderLeft: `3px solid ${T.vino}`, paddingLeft: 10 }}><AutoTextarea fk={block.id} value={block.text} placeholder="Cita…" onChange={(e) => updText(block.id, e.target.value)} onKeyDown={(e) => kd(e, block, index)} style={{ ...baseTA, fontStyle: "italic", color: T.inkSoft }} /></div>;
      case "callout": return <div style={{ display: "flex", gap: 8, background: hexA(T.vino, 0.07), border: `1px solid ${hexA(T.vino, 0.2)}`, borderRadius: 10, padding: "8px 10px" }}><span style={{ fontSize: 15 }}>💡</span><AutoTextarea fk={block.id} value={block.text} placeholder="Destacado…" onChange={(e) => updText(block.id, e.target.value)} onKeyDown={(e) => kd(e, block, index)} style={{ ...baseTA, padding: 0 }} /></div>;
      case "code": return <AutoTextarea fk={block.id} value={block.text} placeholder="Código…" onChange={(e) => updText(block.id, e.target.value)} onKeyDown={(e) => kd(e, block, index)} style={{ fontFamily: "ui-monospace, Menlo, monospace", fontSize: 13, background: "#2A2420", color: "#F3ECE0", borderRadius: 8, padding: "10px 12px", width: "100%", border: "none", outline: "none", resize: "none", overflow: "hidden", lineHeight: 1.5, boxSizing: "border-box" }} />;
      case "divider": return <div style={{ height: 1, background: T.line, margin: "10px 0" }} />;
      case "bullet": case "number": return <div>{block.items.map((it, idx) => <div key={idx} style={{ display: "flex", alignItems: "flex-start", gap: 8, padding: "1px 0" }}><span style={{ fontSize: 14, color: T.inkSoft, minWidth: 18, textAlign: "right", lineHeight: 1.7, userSelect: "none" }}>{block.type === "number" ? `${idx + 1}.` : "•"}</span><input data-fk={`${block.id}:${idx}`} value={it} placeholder="Elemento" onChange={(e) => updItem(block.id, idx, e.target.value)} onKeyDown={(e) => listKey(e, block, idx)} style={itemInput} /></div>)}</div>;
      case "check": return <div>{block.items.map((it, idx) => <div key={idx} style={{ display: "flex", alignItems: "center", gap: 8, padding: "1px 0" }}><button onClick={() => toggleCheck(block.id, idx)} style={iconBtn}>{it.done ? <CheckCircle2 size={17} color="#8A9A7B" /> : <Circle size={17} color={T.inkSoft} />}</button><input data-fk={`${block.id}:${idx}`} value={it.text} placeholder="Pendiente" onChange={(e) => updItem(block.id, idx, e.target.value)} onKeyDown={(e) => listKey(e, block, idx)} style={{ ...itemInput, color: it.done ? T.inkSoft : T.ink, textDecoration: it.done ? "line-through" : "none" }} /></div>)}</div>;
      default: return <AutoTextarea fk={block.id} value={block.text} placeholder="Escribe algo, o '/' para comandos" onChange={(e) => updText(block.id, e.target.value)} onKeyDown={(e) => kd(e, block, index)} style={baseTA} />;
    }
  };
  return (
    <div ref={wrapRef} style={{ background: T.card, borderRadius: 16, border: `1px solid ${T.line}`, padding: "24px 26px", maxWidth: 780, margin: "0 auto" }}>
      <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Sin título" style={{ width: "100%", border: "none", background: "transparent", outline: "none", fontSize: 26, fontWeight: 700, color: T.ink, fontFamily: "inherit", marginBottom: 2 }} />
      <p style={{ fontSize: 12, color: T.inkSoft, margin: "0 0 16px" }}>Escribe <b>/</b> para insertar bloques (título, listas, código…)</p>
      {blocks.map((block, index) => (
        <div key={block.id} style={{ position: "relative", display: "flex", alignItems: "flex-start", gap: 4, marginBottom: 1 }}>
          <div style={{ flex: 1, minWidth: 0 }}>{body(block, index)}{menu(block.id)}</div>
          <button onClick={() => removeBlock(block.id, index)} title="Eliminar bloque" style={{ ...iconBtn, padding: 3, opacity: 0.35, marginTop: 2 }}><X size={13} color={T.inkSoft} /></button>
        </div>
      ))}
      <button onClick={() => setBlocks((bs) => { const t = newBlock("text"); setPendingFocus(t.id); return [...bs, t]; })} style={{ display: "flex", alignItems: "center", gap: 6, marginTop: 12, background: "transparent", border: "none", color: T.inkSoft, fontSize: 13, cursor: "pointer", fontFamily: "inherit" }}><Plus size={15} />Agregar bloque</button>
    </div>
  );
}

// ---------- Day Column ----------
function layout(items) {
  const sorted = [...items].sort((a, b) => a.block.startMin - b.block.startMin || a.block.endMin - b.block.endMin);
  const result = []; let cluster = [], clusterEnd = -1;
  const flush = () => { if (!cluster.length) return; const cols = []; cluster.forEach((it) => { let placed = false; for (let c = 0; c < cols.length; c++) { if (cols[c] <= it.block.startMin) { it._lane = c; cols[c] = it.block.endMin; placed = true; break; } } if (!placed) { it._lane = cols.length; cols.push(it.block.endMin); } }); const lanes = cols.length; cluster.forEach((it) => { it._lanes = lanes; result.push(it); }); cluster = []; };
  sorted.forEach((it) => { if (cluster.length && it.block.startMin >= clusterEnd) { flush(); clusterEnd = -1; } cluster.push(it); clusterEnd = Math.max(clusterEnd, it.block.endMin); });
  flush(); return result;
}
function DayColumn({ date, single, items, projById, tasks, dayStartMin, dayEndMin, hoursLen, isToday, nowMin, last, onCellClick, onDrop, onDragOverCol, onBlockClick, onBlockDragStart, minFromY, habitLog, onHabitToggle, habitMonthCount, showCategoryColors }) {
  const colH = hoursLen * HOUR_PX, idx = dayIndexMon(date);
  return (
    <div style={{ flex: single ? "1 1 auto" : "1 1 0", minWidth: single ? 280 : 90 }}>
      <div style={{ height: 36, textAlign: "center", borderBottom: `1px solid ${T.line}` }}>
        <div style={{ fontSize: 11, color: T.inkSoft, textTransform: "uppercase", letterSpacing: 0.5 }}>{single ? DAYFULL[idx] : DAYS[idx]}</div>
        <div style={{ fontSize: 15, fontWeight: 700, color: isToday ? "#fff" : T.ink, background: isToday ? T.vino : "transparent", borderRadius: 8, display: "inline-block", minWidth: 24, lineHeight: "22px", marginTop: 1 }}>{date.getDate()}</div>
      </div>
      <div onClick={(e) => { const r = e.currentTarget.getBoundingClientRect(); onCellClick(minFromY(e.clientY - r.top)); }} onDragOver={onDragOverCol} onDrop={(e) => { const r = e.currentTarget.getBoundingClientRect(); onDrop(e.clientY - r.top); }} className="ts-cell"
        style={{ position: "relative", height: colH, cursor: "pointer", borderRight: last ? "none" : `1px solid ${T.creamDeep}`, backgroundImage: `repeating-linear-gradient(to bottom, transparent 0, transparent ${HOUR_PX - 1}px, ${T.creamDeep} ${HOUR_PX - 1}px, ${T.creamDeep} ${HOUR_PX}px)` }}>
        {isToday && nowMin >= dayStartMin && nowMin <= dayEndMin && <div style={{ position: "absolute", left: 0, right: 0, top: (nowMin - dayStartMin) * PX_PER_MIN, height: 2, background: "#D14545", zIndex: 5 }}><span style={{ position: "absolute", left: -4, top: -3, width: 8, height: 8, borderRadius: "50%", background: "#D14545" }} /></div>}
        {layout(items).map(({ block: b, _lane, _lanes, dateKey: instKey }) => {
          const top = (b.startMin - dayStartMin) * PX_PER_MIN, h = Math.max(14, (b.endMin - b.startMin) * PX_PER_MIN), proj = projById(b.projectId), cat = b.category ? CATEGORIES[b.category] : null, color = (showCategoryColors && cat) ? cat.color : (proj ? proj.color : "#999"), linkedDone = b.taskId && tasks.find((t) => t.id === b.taskId)?.status === "done", compact = h < 34;
          const habitState = b.recurring ? habitLog[`${b.id}|${instKey}`] : undefined;
          const monthCount = b.recurring ? habitMonthCount(b.id, instKey) : 0;
          return (
            <div key={b.id + toKey(date)} draggable onDragStart={() => onBlockDragStart(b)} onClick={(e) => { e.stopPropagation(); onBlockClick(b); }} style={{ position: "absolute", top, height: h - 2, left: `calc(${(_lane / _lanes) * 100}% + 2px)`, width: `calc(${100 / _lanes}% - 4px)`, background: hexA(color, 0.16), borderLeft: `3px solid ${color}`, borderRadius: 7, padding: compact ? "1px 6px" : "3px 6px", cursor: "grab", overflow: "hidden", zIndex: 3, boxSizing: "border-box" }}>
              <div style={{ display: "flex", alignItems: "center", gap: 4, fontWeight: 600, color: T.ink, fontSize: 11.5, lineHeight: 1.2, textDecoration: linkedDone ? "line-through" : "none", opacity: linkedDone ? 0.6 : 1, whiteSpace: compact ? "nowrap" : "normal", overflow: "hidden", textOverflow: "ellipsis" }}>
                {b.recurring && (
                  <button onClick={(e) => { e.stopPropagation(); onHabitToggle(b.id, instKey); }} title={habitState === "full" ? "Completo — clic para pasar a mínimo" : habitState === "min" ? "Mínimo viable — clic para quitar" : "Marcar como hecho"} style={{ ...iconBtn, padding: 0, flexShrink: 0 }}>
                    {habitState === "full" ? <CheckCircle2 size={12} color="#8A9A7B" /> : habitState === "min" ? <CircleDot size={12} color="#c9a56b" /> : <Circle size={12} color={color} />}
                  </button>
                )}
                {showCategoryColors && cat && <CatIcon name={cat.icon} size={11} color={color} />}
                {b.title}
              </div>
              {!compact && <div style={{ color: T.inkSoft, fontSize: 10, marginTop: 1 }}>{fmtTime(b.startMin)}–{fmtTime(b.endMin)}{b.recurring && ` · ${monthCount} este mes`}</div>}
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ---------- Shared UI ----------
function Panel({ title, icon, action, children }) {
  return <div style={{ background: T.card, borderRadius: 16, border: `1px solid ${T.line}`, padding: 14 }}><div style={{ display: "flex", alignItems: "center", gap: 7, marginBottom: 12 }}><span style={{ color: T.vino }}>{icon}</span><h2 style={{ fontSize: 14, fontWeight: 700, margin: 0, flex: 1 }}>{title}</h2>{action}</div>{children}</div>;
}
const Empty = ({ text }) => <p style={{ fontSize: 12, color: T.inkSoft, fontStyle: "italic", margin: "4px 0" }}>{text}</p>;
function Overlay({ children }) { return <div style={{ position: "fixed", inset: 0, background: "rgba(58,46,42,.4)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 50, padding: 16 }}><div style={{ background: T.card, borderRadius: 16, padding: 20, width: 360, maxWidth: "100%", boxShadow: "0 20px 60px rgba(0,0,0,.2)", maxHeight: "90vh", overflowY: "auto" }}>{children}</div></div>; }
const ModalHead = ({ title, onClose }) => <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 16 }}><h3 style={{ margin: 0, fontSize: 17, fontWeight: 700 }}>{title}</h3><button onClick={onClose} style={iconBtn}><X size={18} /></button></div>;

function BlockModal({ data, projects, tasks, dayStartMin, dayEndMin, onClose, onSave, onDelete }) {
  const refDate = parseKey(data.dateKey || data._instanceDateKey || toKey(new Date()));
  const [title, setTitle] = useState(data.title || "");
  const [category, setCategory] = useState(data.category || "");
  const [projectId, setProjectId] = useState(data.projectId || (projects[0]?.id ?? ""));
  const [start, setStart] = useState(data.startMin ?? dayStartMin);
  const [end, setEnd] = useState(data.endMin ?? Math.min((data.startMin ?? dayStartMin) + 30, dayEndMin));
  const [taskId, setTaskId] = useState(data.taskId || "");
  const [recurring, setRecurring] = useState(!!data.recurring);
  const [recurDays, setRecurDays] = useState(data.recurDays || [dayIndexMon(refDate)]);
  const fallbackDateKey = data.dateKey || data._instanceDateKey || toKey(new Date());
  const backlog = tasks.filter((t) => t.status !== "done" && (!projectId || t.projectId === projectId));
  const toggleDay = (i) => setRecurDays((d) => d.includes(i) ? d.filter((x) => x !== i) : [...d, i].sort());
  const submit = () => { const finalTitle = title.trim() || (taskId ? tasks.find((t) => t.id === taskId)?.title : "") || "Bloque"; const s = Math.min(start, dayEndMin - SNAP), e = Math.max(s + SNAP, end); if (recurring) onSave({ id: data.id, recurring: true, recurDays: recurDays.length ? recurDays : [dayIndexMon(refDate)], startMin: s, endMin: e, projectId, category: category || null, taskId: taskId || null, title: finalTitle }); else onSave({ id: data.id, dateKey: data.dateKey || fallbackDateKey, startMin: s, endMin: e, projectId, category: category || null, taskId: taskId || null, title: finalTitle }); };
  return (
    <Overlay>
      <ModalHead title={data.id ? "Editar bloque" : "Nuevo bloque"} onClose={onClose} />
      <Field label="Título"><input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="¿Qué vas a hacer?" style={inputS} autoFocus /></Field>
      <Field label="Tipo de actividad">
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6 }}>
          {CATEGORY_LIST.map((c) => {
            const active = category === c.key;
            return (
              <button key={c.key} type="button" onClick={() => setCategory(active ? "" : c.key)} style={{ display: "flex", alignItems: "center", gap: 6, padding: "8px 9px", borderRadius: 9, border: `1.5px solid ${active ? c.color : T.line}`, background: active ? hexA(c.color, 0.12) : T.cream, cursor: "pointer", fontFamily: "inherit" }}>
                <CatIcon name={c.icon} size={14} color={active ? c.color : T.inkSoft} />
                <span style={{ fontSize: 12, fontWeight: active ? 600 : 400, color: active ? c.color : T.inkSoft }}>{c.label}</span>
              </button>
            );
          })}
        </div>
      </Field>
      <Field label="Proyecto"><select value={projectId} onChange={(e) => { setProjectId(e.target.value); setTaskId(""); }} style={inputS}>{projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></Field>
      <div style={{ display: "flex", gap: 10 }}><Field label="Inicia"><input type="time" value={minToHHMM(start)} step={300} onChange={(e) => setStart(hhmmToMin(e.target.value))} style={inputS} /></Field><Field label="Termina"><input type="time" value={minToHHMM(end)} step={300} onChange={(e) => setEnd(hhmmToMin(e.target.value))} style={inputS} /></Field></div>
      <div style={{ marginBottom: 12 }}>
        <button onClick={() => setRecurring((r) => !r)} style={{ display: "flex", alignItems: "center", gap: 8, width: "100%", padding: "9px 11px", borderRadius: 9, border: `1.5px solid ${recurring ? T.vino : T.line}`, background: recurring ? hexA(T.vino, 0.08) : T.cream, cursor: "pointer", fontFamily: "inherit" }}><Repeat size={15} color={recurring ? T.vino : T.inkSoft} /><span style={{ fontSize: 13, fontWeight: 600, color: recurring ? T.vino : T.ink, flex: 1, textAlign: "left" }}>Repetir cada semana</span><span style={{ width: 34, height: 20, borderRadius: 12, background: recurring ? T.vino : T.line, position: "relative", transition: ".2s" }}><span style={{ position: "absolute", top: 2, left: recurring ? 16 : 2, width: 16, height: 16, borderRadius: "50%", background: "#fff", transition: ".2s" }} /></span></button>
        {recurring && <div style={{ display: "flex", gap: 5, marginTop: 8 }}>{DAYCHIP.map((c, i) => <button key={i} onClick={() => toggleDay(i)} style={{ flex: 1, padding: "7px 0", borderRadius: 8, border: `1.5px solid ${recurDays.includes(i) ? T.vino : T.line}`, background: recurDays.includes(i) ? T.vino : T.card, color: recurDays.includes(i) ? "#fff" : T.inkSoft, fontWeight: 700, fontSize: 12, cursor: "pointer" }}>{c}</button>)}</div>}
      </div>
      {!recurring && backlog.length > 0 && <Field label="Vincular tarea (opcional)"><select value={taskId} onChange={(e) => { setTaskId(e.target.value); const t = tasks.find((x) => x.id === e.target.value); if (t && !title.trim()) setTitle(t.title); }} style={inputS}><option value="">— Ninguna —</option>{backlog.map((t) => <option key={t.id} value={t.id}>{t.title}</option>)}</select></Field>}
      <div style={{ display: "flex", gap: 8, marginTop: 14 }}>{data.id && <button onClick={() => onDelete(data.id)} style={{ ...btnGhost, color: "#B5654A" }}><Trash2 size={15} /></button>}<button onClick={submit} style={{ ...btnPrimary, flex: 1 }}>{data.id ? "Guardar" : "Crear bloque"}</button></div>
    </Overlay>
  );
}
function TaskModal({ projects, onClose, onSave }) {
  const [title, setTitle] = useState(""); const [projectId, setProjectId] = useState(projects[0]?.id ?? ""); const [priority, setPriority] = useState("media"); const [due, setDue] = useState("");
  return (
    <Overlay>
      <ModalHead title="Nueva tarea" onClose={onClose} />
      <Field label="Tarea"><input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Describe la tarea" style={inputS} autoFocus /></Field>
      <Field label="Proyecto"><select value={projectId} onChange={(e) => setProjectId(e.target.value)} style={inputS}>{projects.length === 0 && <option value="">Crea un proyecto primero</option>}{projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></Field>
      <Field label="Prioridad"><div style={{ display: "flex", gap: 6 }}>{Object.entries(PRIORITY).map(([k, v]) => <button key={k} onClick={() => setPriority(k)} style={{ flex: 1, padding: "8px 0", borderRadius: 9, border: `1.5px solid ${priority === k ? v.color : T.line}`, background: priority === k ? hexA(v.color, 0.12) : T.card, color: priority === k ? v.color : T.inkSoft, fontWeight: 600, fontSize: 12, cursor: "pointer" }}>{v.label}</button>)}</div></Field>
      <Field label="Fecha límite (opcional)"><input type="date" value={due} onChange={(e) => setDue(e.target.value)} style={inputS} /></Field>
      <button onClick={() => title.trim() && projectId && onSave({ title: title.trim(), projectId, priority, status: "todo", due: due || "" })} style={{ ...btnPrimary, width: "100%", marginTop: 8 }}>Agregar tarea</button>
    </Overlay>
  );
}
function ProjectModal({ existing, onClose, onSave }) {
  const used = existing.map((p) => p.color), firstFree = PALETTE.find((c) => !used.includes(c)) || PALETTE[0];
  const [name, setName] = useState(""); const [color, setColor] = useState(firstFree);
  return (
    <Overlay>
      <ModalHead title="Nuevo proyecto" onClose={onClose} />
      <Field label="Nombre"><input value={name} onChange={(e) => setName(e.target.value)} placeholder="Nombre del proyecto" style={inputS} autoFocus /></Field>
      <Field label="Color"><div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>{PALETTE.map((c) => <button key={c} onClick={() => setColor(c)} style={{ width: 30, height: 30, borderRadius: 9, background: c, border: color === c ? `3px solid ${T.ink}` : "3px solid transparent", cursor: "pointer" }} />)}</div></Field>
      <button onClick={() => name.trim() && onSave({ name: name.trim(), color })} style={{ ...btnPrimary, width: "100%", marginTop: 18 }}>Crear proyecto</button>
    </Overlay>
  );
}
function ProtocolModal({ onClose }) {
  const steps = [
    "Nombra lo que sientes (en voz alta o escrito, una línea).",
    "Acción física inmediata: ducha fría, caminar, respiración — ya sabes cómo se siente hacerlo.",
    "Llama o escribe a tu contacto de apoyo, antes de decidir cualquier cosa.",
    "Espera 20 minutos sin actuar sobre el impulso.",
  ];
  return (
    <Overlay>
      <ModalHead title="Protocolo ante antojo / urgencia" onClose={onClose} />
      <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        {steps.map((s, i) => (
          <div key={i} style={{ display: "flex", gap: 10, alignItems: "flex-start" }}>
            <div style={{ flexShrink: 0, width: 22, height: 22, borderRadius: "50%", background: "#993C1D", color: "#fff", fontSize: 12, fontWeight: 700, display: "flex", alignItems: "center", justifyContent: "center" }}>{i + 1}</div>
            <p style={{ margin: 0, fontSize: 13.5, color: T.ink, lineHeight: 1.4 }}>{s}</p>
          </div>
        ))}
      </div>
      <p style={{ marginTop: 16, fontSize: 12, color: T.inkSoft, borderTop: `1px solid ${T.line}`, paddingTop: 12 }}>
        2 meses de recuperación es un logro real. Esto está para sostenerte, no para exigirte perfección.
      </p>
    </Overlay>
  );
}
function SettingsModal({ settings, onClose, onSave }) {
  const [start, setStart] = useState(settings.startHour), [end, setEnd] = useState(settings.endHour);
  const opts = Array.from({ length: 24 }, (_, i) => i);

  const exportBackup = async () => {
    const cal = await window.storage.get(STORAGE_KEY);
    const canvas = await window.storage.get(CANVAS_KEY);
    const payload = {
      exportedAt: new Date().toISOString(),
      calendario: cal ? JSON.parse(cal.value) : null,
      canvas: canvas ? JSON.parse(canvas.value) : null,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `tu-semana-backup-${toKey(new Date())}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const importBackup = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async (ev) => {
      try {
        const payload = JSON.parse(ev.target.result);
        if (payload.calendario) await window.storage.set(STORAGE_KEY, JSON.stringify(payload.calendario));
        if (payload.canvas) await window.storage.set(CANVAS_KEY, JSON.stringify(payload.canvas));
        alert("Backup restaurado. La página se va a recargar.");
        window.location.reload();
      } catch {
        alert("Ese archivo no se pudo leer. ¿Es un backup exportado desde aquí?");
      }
    };
    reader.readAsText(file);
  };

  return (
    <Overlay>
      <ModalHead title="Rango del día" onClose={onClose} />
      <div style={{ display: "flex", gap: 10 }}><Field label="Empieza"><select value={start} onChange={(e) => setStart(+e.target.value)} style={inputS}>{opts.slice(0, -1).map((h) => <option key={h} value={h}>{fmtTime(h * 60)}</option>)}</select></Field><Field label="Termina"><select value={end} onChange={(e) => setEnd(+e.target.value)} style={inputS}>{opts.filter((h) => h > start).map((h) => <option key={h} value={h}>{fmtTime(h * 60)}</option>)}</select></Field></div>
      <button onClick={() => onSave({ startHour: start, endHour: end })} style={{ ...btnPrimary, width: "100%", marginTop: 18 }}>Guardar</button>

      <div style={{ marginTop: 22, paddingTop: 16, borderTop: `1px solid ${T.line}` }}>
        <label style={{ fontSize: 12, fontWeight: 600, color: T.inkSoft, display: "block", marginBottom: 8 }}>Respaldo de datos</label>
        <div style={{ display: "flex", gap: 8 }}>
          <button onClick={exportBackup} style={{ ...btnGhost, flex: 1 }}>Descargar backup</button>
          <label style={{ ...btnGhost, flex: 1, textAlign: "center", cursor: "pointer" }}>
            Restaurar
            <input type="file" accept="application/json" onChange={importBackup} style={{ display: "none" }} />
          </label>
        </div>
        <p style={{ fontSize: 11, color: T.inkSoft, marginTop: 6 }}>
          Todo vive en este navegador por ahora. Descarga un backup de vez en cuando, sobre todo antes de limpiar caché o cambiar de equipo.
        </p>
      </div>
    </Overlay>
  );
}
const Field = ({ label, children }) => <div style={{ marginBottom: 12, flex: 1 }}><label style={{ fontSize: 12, fontWeight: 600, color: T.inkSoft, display: "block", marginBottom: 5 }}>{label}</label>{children}</div>;

const inputS = { width: "100%", padding: "9px 11px", borderRadius: 9, border: `1px solid ${T.line}`, fontSize: 14, color: T.ink, background: T.cream, boxSizing: "border-box", outline: "none", fontFamily: "inherit" };
const btnPrimary = { background: T.vino, color: "#fff", border: "none", borderRadius: 10, padding: "10px 16px", fontSize: 14, fontWeight: 600, cursor: "pointer", fontFamily: "inherit" };
const btnGhost = { background: T.card, color: T.ink, border: `1px solid ${T.line}`, borderRadius: 10, padding: "8px 14px", fontSize: 13, fontWeight: 600, cursor: "pointer", fontFamily: "inherit" };
const iconBtn = { background: "transparent", border: "none", cursor: "pointer", padding: 4, display: "flex", alignItems: "center", justifyContent: "center", color: T.ink, borderRadius: 6 };
const addBtn = { background: T.creamDeep, border: "none", borderRadius: 8, width: 26, height: 26, display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer", color: T.vino };
// hexA imported from theme.js
