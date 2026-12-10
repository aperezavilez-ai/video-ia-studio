"use client"

import { useState, useEffect, useRef } from "react"
import { useParams, useRouter } from "next/navigation"
import {
  Film,
  ArrowLeft,
  Save,
  CheckCircle2,
  Sparkles,
  Users,
  MapPin,
  BookOpen,
  Clock,
  Plus,
  Minus,
  Trash2,
  Clapperboard,
  Camera,
  Lock,
  FileText,
  ShieldCheck,
  Send,
  MessageSquare,
  Loader2,
  Maximize2,
} from "lucide-react"

interface Scene {
  id: string
  number: number
  title: string
  prompt: string
  status: "pending" | "generating" | "completed"
  approved?: boolean
  durationSec: number
  slugline?: string
  location?: string
  time_of_day?: string
  summary?: string
  action?: string
  characters_present?: string[]
  dialogues?: Array<{ character: string; text: string; delivery?: string; verbal_intention?: string }>
  camera?: {
    shot_type?: string
    movement?: string
    transition_in?: string
    transition_out?: string
    lens_mood?: string
  }
  visual_intention?: string
  verbal_intention?: string
  wardrobe_continuity?: string
  continuity_in?: string
  continuity_out?: string
  mood?: string
  production_script?: string
}

interface Character {
  id: string
  name: string
  role: string
  prompt: string
  appearance?: string
  wardrobe?: string
  voice_type?: string
}

interface LocationT {
  name: string
  time_of_day?: string
  description?: string
  lighting?: string
  atmosphere?: string
}

interface ChatMessage {
  role: "user" | "assistant" | "system"
  content: string
}

type Selection = { kind: "guion" } | { kind: "biblia" } | { kind: "clip"; id: string }
type Pos = { x: number; y: number }

const emptyCamera = {
  shot_type: "",
  movement: "",
  transition_in: "",
  transition_out: "",
  lens_mood: "",
}

const NODE_W = 264

function buildProductionScript(scene: Scene): string {
  if (scene.production_script?.trim()) return scene.production_script
  const dialogues =
    scene.dialogues && scene.dialogues.length > 0
      ? scene.dialogues
          .map((d) => `${d.character}\n(${d.delivery || "natural"})\n${d.text}`)
          .join("\n\n")
      : "(Sin diálogo — acción visual)"
  return [
    scene.slugline || scene.title,
    "",
    scene.summary ? `RESUMEN: ${scene.summary}` : "",
    scene.action ? `ACCIÓN: ${scene.action}` : "",
    "",
    "DIÁLOGOS:",
    dialogues,
    "",
    scene.camera
      ? `CÁMARA: ${scene.camera.shot_type || ""} / ${scene.camera.movement || ""} | ${scene.camera.transition_in || "cut"} → ${scene.camera.transition_out || "cut"}`
      : "",
    scene.visual_intention ? `INTENCIÓN VISUAL: ${scene.visual_intention}` : "",
    scene.verbal_intention ? `INTENCIÓN VERBAL: ${scene.verbal_intention}` : "",
    scene.wardrobe_continuity ? `VESTUARIO: ${scene.wardrobe_continuity}` : "",
    "",
    `PROMPT GENERACIÓN:\n${scene.prompt || ""}`,
  ]
    .filter((line) => line !== "")
    .join("\n")
}

function presentNames(scene: Scene): string[] {
  if (scene.characters_present && scene.characters_present.length > 0) {
    return scene.characters_present
  }
  const names = (scene.dialogues || []).map((d) => d.character).filter(Boolean)
  return Array.from(new Set(names))
}

function formatDuration(totalSec: number): string {
  const m = Math.floor(totalSec / 60)
  const s = Math.round(totalSec % 60)
  return `${m}:${String(s).padStart(2, "0")}`
}

function defaultPos(id: string, scenes: Scene[]): Pos {
  if (id === "guion") return { x: 40, y: 40 }
  if (id === "biblia") return { x: 40, y: 320 }
  if (id === "motor") {
    const i = scenes.length
    return { x: 380 + (i % 4) * 330, y: 40 + Math.floor(i / 4) * 250 }
  }
  const idx = scenes.findIndex((s) => s.id === id)
  const i = idx >= 0 ? idx : 0
  return { x: 380 + (i % 4) * 330, y: 40 + Math.floor(i / 4) * 250 }
}

export default function ProjectStudioPanel() {
  const params = useParams()
  const router = useRouter()
  const projectId = params?.id as string

  const [loaded, setLoaded] = useState(false)
  const [notFound, setNotFound] = useState(false)
  const [projectTitle, setProjectTitle] = useState("")
  const [projectGenre, setProjectGenre] = useState("")
  const [logline, setLogline] = useState("")
  const [continuityBible, setContinuityBible] = useState("")
  const [scriptText, setScriptText] = useState("")
  const [scenes, setScenes] = useState<Scene[]>([])
  const [characters, setCharacters] = useState<Character[]>([])
  const [locations, setLocations] = useState<LocationT[]>([])
  const [selection, setSelection] = useState<Selection>({ kind: "guion" })
  const [savedSuccess, setSavedSuccess] = useState(false)
  const [newSceneTitle, setNewSceneTitle] = useState("")
  const [gateMode, setGateMode] = useState<"ask" | "auto">("ask")
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([])
  const [chatInput, setChatInput] = useState("")
  const [chatBusy, setChatBusy] = useState(false)
  const chatBoxRef = useRef<HTMLDivElement | null>(null)

  const [positions, setPositions] = useState<Record<string, Pos>>({})
  const [scale, setScale] = useState(0.85)
  const [pan, setPan] = useState<Pos>({ x: 10, y: 10 })
  const nodeRefs = useRef<Record<string, HTMLDivElement | null>>({})
  const dragRef = useRef<{ id: string; startX: number; startY: number; orig: Pos } | null>(null)
  const panRef = useRef<{ startX: number; startY: number; orig: Pos } | null>(null)
  const positionsRef = useRef<Record<string, Pos>>({})
  positionsRef.current = positions

  useEffect(() => {
    try {
      const stored = localStorage.getItem("video_ia_projects")
      if (!stored) {
        setNotFound(true)
        setLoaded(true)
        return
      }
      const parsed = JSON.parse(stored)
      const found = Array.isArray(parsed)
        ? parsed.find((p: any) => String(p.id) === String(projectId))
        : null
      if (!found) {
        setNotFound(true)
        setLoaded(true)
        return
      }
      setProjectTitle(found.title || "Proyecto sin título")
      setProjectGenre(found.genre || "")
      setLogline(found.logline || "")
      setContinuityBible(found.continuity_bible || "")
      if (found.gate_mode === "auto" || found.gate_mode === "ask") setGateMode(found.gate_mode)
      if (typeof found.script === "string") setScriptText(found.script)
      if (found.node_positions && typeof found.node_positions === "object") {
        setPositions(found.node_positions)
      }
      if (Array.isArray(found.director_chat)) {
        setChatMessages(
          found.director_chat
            .filter((m: any) => m && typeof m.content === "string")
            .map((m: any) => ({
              role: m.role === "user" || m.role === "system" ? m.role : "assistant",
              content: m.content,
            })),
        )
      }
      const mappedScenes: Scene[] = Array.isArray(found.scenes)
        ? found.scenes.map((s: any, idx: number) => ({
            id: String(s.id || `s${idx + 1}`),
            number: Number(s.number || idx + 1),
            title: s.title || `Clip ${idx + 1}`,
            prompt: s.prompt || "",
            status: s.status || "pending",
            approved: Boolean(s.approved),
            durationSec: Number(s.durationSec || s.duration_sec || 6),
            slugline: s.slugline,
            location: s.location,
            time_of_day: s.time_of_day,
            summary: s.summary,
            action: s.action,
            characters_present: s.characters_present || [],
            dialogues: s.dialogues || [],
            camera: s.camera,
            visual_intention: s.visual_intention,
            verbal_intention: s.verbal_intention,
            wardrobe_continuity: s.wardrobe_continuity,
            continuity_in: s.continuity_in,
            continuity_out: s.continuity_out,
            mood: s.mood,
            production_script: s.production_script,
          }))
        : []
      setScenes(mappedScenes)
      if (mappedScenes[0]) setSelection({ kind: "clip", id: mappedScenes[0].id })
      if (Array.isArray(found.characters)) {
        setCharacters(
          found.characters.map((c: any, idx: number) => ({
            id: String(c.id || `c${idx + 1}`),
            name: c.name || `Personaje ${idx + 1}`,
            role: c.role || "",
            prompt: c.prompt || "",
            appearance: c.appearance,
            wardrobe: c.wardrobe,
            voice_type: c.voice_type,
          })),
        )
      }
      if (Array.isArray(found.locations)) {
        setLocations(
          found.locations.map((l: any) => ({
            name: l.name || "Locación",
            time_of_day: l.time_of_day,
            description: l.description,
            lighting: l.lighting,
            atmosphere: l.atmosphere,
          })),
        )
      }
      setLoaded(true)
    } catch {
      setNotFound(true)
      setLoaded(true)
    }
  }, [projectId])

  useEffect(() => {
    const box = chatBoxRef.current
    if (box) box.scrollTop = box.scrollHeight
  }, [chatMessages, chatBusy])

  const selected =
    selection.kind === "clip" ? scenes.find((s) => s.id === selection.id) || null : null
  const selectedCamera = selected?.camera || emptyCamera
  const totalSec = scenes.reduce((sum, s) => sum + (Number(s.durationSec) || 0), 0)
  const approvedCount = scenes.filter((s) => s.approved).length

  const posOf = (id: string): Pos => positions[id] || defaultPos(id, scenes)

  const updateScene = (id: string, patch: Partial<Scene>) => {
    setScenes((prev) =>
      prev.map((s) => (s.id === id ? { ...s, ...patch, production_script: undefined } : s)),
    )
  }

  const writeRecord = (patch: Record<string, unknown>) => {
    try {
      const stored = localStorage.getItem("video_ia_projects")
      const projects = stored ? JSON.parse(stored) : []
      if (Array.isArray(projects)) {
        const idx = projects.findIndex((p: any) => String(p.id) === String(projectId))
        if (idx >= 0) {
          projects[idx] = { ...projects[idx], ...patch }
          localStorage.setItem("video_ia_projects", JSON.stringify(projects))
        }
      }
    } catch (e) {
      console.warn("No se pudo guardar localmente", e)
    }
  }

  const handleSave = () => {
    writeRecord({
      title: projectTitle,
      genre: projectGenre,
      logline,
      continuity_bible: continuityBible,
      gate_mode: gateMode,
      script: scriptText,
      director_chat: chatMessages,
      node_positions: positions,
      scenes: scenes.map((s) => ({
        id: s.id,
        number: s.number,
        title: s.title,
        prompt: s.prompt,
        status: s.status,
        approved: Boolean(s.approved),
        durationSec: s.durationSec,
        slugline: s.slugline,
        location: s.location,
        time_of_day: s.time_of_day,
        summary: s.summary,
        action: s.action,
        characters_present: presentNames(s),
        dialogues: s.dialogues || [],
        camera: s.camera,
        visual_intention: s.visual_intention,
        verbal_intention: s.verbal_intention,
        wardrobe_continuity: s.wardrobe_continuity,
        continuity_in: s.continuity_in,
        continuity_out: s.continuity_out,
        mood: s.mood,
        production_script: buildProductionScript(s),
      })),
      characters,
      locations,
      updatedAt: new Date().toISOString(),
    })
    setSavedSuccess(true)
    setTimeout(() => setSavedSuccess(false), 2500)
  }

  const sendChat = async () => {
    const text = chatInput.trim()
    if (!text || chatBusy) return
    const userMsg: ChatMessage = { role: "user", content: text }
    const withUser = [...chatMessages, userMsg]
    setChatMessages(withUser)
    writeRecord({ director_chat: withUser })
    setChatInput("")
    setChatBusy(true)
    try {
      const res = await fetch("/api/director/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          messages: withUser.filter((m) => m.role === "user" || m.role === "assistant"),
          project: {
            title: projectTitle,
            genre: projectGenre,
            logline,
            continuity_bible: continuityBible,
            characters: characters.map((c) => ({ name: c.name, role: c.role, appearance: c.appearance, wardrobe: c.wardrobe })),
            locations: locations.map((l) => ({ name: l.name, time_of_day: l.time_of_day })),
            clips: scenes.map((s) => ({
              number: s.number,
              slugline: s.slugline || s.title,
              summary: s.summary,
              prompt: s.prompt,
              approved: Boolean(s.approved),
              duration_sec: s.durationSec,
            })),
          },
        }),
      })
      const data = await res.json().catch(() => null)
      const reply: ChatMessage =
        data && data.ok && typeof data.reply === "string"
          ? { role: "assistant", content: data.reply }
          : {
              role: "system",
              content:
                "El Director no respondió en este momento (" +
                (data?.detail || "sin conexión con el gateway") +
                "). Tu mensaje quedó guardado en el historial del proyecto.",
            }
      const final = [...withUser, reply]
      setChatMessages(final)
      writeRecord({ director_chat: final })
    } catch {
      const final: ChatMessage[] = [
        ...withUser,
        {
          role: "system",
          content:
            "El Director no respondió en este momento (sin conexión). Tu mensaje quedó guardado en el historial del proyecto.",
        },
      ]
      setChatMessages(final)
      writeRecord({ director_chat: final })
    } finally {
      setChatBusy(false)
    }
  }

  const handleAddScene = () => {
    if (!newSceneTitle.trim()) return
    const scene: Scene = {
      id: `s${Date.now()}`,
      number: scenes.length + 1,
      title: newSceneTitle.trim(),
      prompt: "",
      status: "pending",
      approved: false,
      durationSec: 6,
      dialogues: [],
      characters_present: [],
    }
    const nextScenes = [...scenes, scene]
    setScenes(nextScenes)
    setPositions((prev) => ({ ...prev, [scene.id]: defaultPos(scene.id, nextScenes) }))
    setSelection({ kind: "clip", id: scene.id })
    setNewSceneTitle("")
  }

  const handleDeleteScene = (id: string) => {
    setScenes((prev) => {
      const next = prev.filter((s) => s.id !== id)
      if (selection.kind === "clip" && selection.id === id) {
        setSelection(next[0] ? { kind: "clip", id: next[0].id } : { kind: "guion" })
      }
      return next
    })
    setPositions((prev) => {
      const copy = { ...prev }
      delete copy[id]
      return copy
    })
  }

  // ---- Canvas de nodos (estilo ComfyUI) ----
  const startNodeDrag = (e: React.PointerEvent, id: string) => {
    e.stopPropagation()
    dragRef.current = { id, startX: e.clientX, startY: e.clientY, orig: posOf(id) }
    const move = (ev: PointerEvent) => {
      const d = dragRef.current
      if (!d) return
      const dx = (ev.clientX - d.startX) / scale
      const dy = (ev.clientY - d.startY) / scale
      setPositions((prev) => ({ ...prev, [d.id]: { x: d.orig.x + dx, y: d.orig.y + dy } }))
    }
    const up = () => {
      window.removeEventListener("pointermove", move)
      window.removeEventListener("pointerup", up)
      dragRef.current = null
      writeRecord({ node_positions: positionsRef.current })
    }
    window.addEventListener("pointermove", move)
    window.addEventListener("pointerup", up)
  }

  const startPan = (e: React.PointerEvent) => {
    if ((e.target as HTMLElement).closest("[data-node]")) return
    panRef.current = { startX: e.clientX, startY: e.clientY, orig: pan }
    const move = (ev: PointerEvent) => {
      const p = panRef.current
      if (!p) return
      setPan({ x: p.orig.x + (ev.clientX - p.startX), y: p.orig.y + (ev.clientY - p.startY) })
    }
    const up = () => {
      window.removeEventListener("pointermove", move)
      window.removeEventListener("pointerup", up)
      panRef.current = null
    }
    window.addEventListener("pointermove", move)
    window.addEventListener("pointerup", up)
  }

  const edges: Array<[string, string]> = [["guion", "biblia"]]
  if (scenes.length > 0) {
    edges.push(["biblia", scenes[0].id])
    for (let i = 0; i < scenes.length - 1; i++) edges.push([scenes[i].id, scenes[i + 1].id])
    edges.push([scenes[scenes.length - 1].id, "motor"])
  } else {
    edges.push(["biblia", "motor"])
  }

  const wirePath = (from: string, to: string): string => {
    const a = posOf(from)
    const b = posOf(to)
    const ha = nodeRefs.current[from]?.offsetHeight || 110
    const hb = nodeRefs.current[to]?.offsetHeight || 110
    const x1 = a.x + NODE_W
    const y1 = a.y + ha / 2
    const x2 = b.x
    const y2 = b.y + hb / 2
    const dx = Math.max(50, Math.abs(x2 - x1) / 2)
    return `M ${x1} ${y1} C ${x1 + dx} ${y1}, ${x2 - dx} ${y2}, ${x2} ${y2}`
  }

  const isSelected = (id: string): boolean => {
    if (id === "guion") return selection.kind === "guion"
    if (id === "biblia") return selection.kind === "biblia"
    return selection.kind === "clip" && selection.id === id
  }

  const selectNode = (id: string) => {
    if (id === "guion") setSelection({ kind: "guion" })
    else if (id === "biblia") setSelection({ kind: "biblia" })
    else if (id !== "motor") setSelection({ kind: "clip", id })
  }

  const nodeShell = (
    id: string,
    headerCls: string,
    icon: React.ReactNode,
    title: string,
    body: React.ReactNode,
    opts?: { noInput?: boolean; noOutput?: boolean },
  ) => {
    const p = posOf(id)
    const sel = isSelected(id)
    return (
      <div
        data-node="1"
        ref={(el) => {
          nodeRefs.current[id] = el
        }}
        className={`absolute rounded-lg overflow-visible bg-[#171a21] border shadow-2xl shadow-black/60 ${
          sel ? "border-cyan-400 ring-2 ring-cyan-500/60" : "border-slate-600/70"
        }`}
        style={{ left: p.x, top: p.y, width: NODE_W }}
        onPointerDown={() => selectNode(id)}
      >
        {!opts?.noInput && (
          <span className="absolute -left-[7px] top-1/2 -translate-y-1/2 h-3.5 w-3.5 rounded-full bg-slate-300 border-2 border-slate-500 z-10" />
        )}
        {!opts?.noOutput && (
          <span className="absolute -right-[7px] top-1/2 -translate-y-1/2 h-3.5 w-3.5 rounded-full bg-cyan-300 border-2 border-cyan-600 z-10" />
        )}
        <div
          className={`flex items-center gap-2 px-3 py-2 rounded-t-lg cursor-grab active:cursor-grabbing select-none ${headerCls}`}
          onPointerDown={(e) => startNodeDrag(e, id)}
        >
          {icon}
          <span className="text-xs font-bold tracking-wide text-white truncate">{title}</span>
        </div>
        <div className="px-3 py-2.5">{body}</div>
      </div>
    )
  }

  const inputCls =
    "w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-sm text-white placeholder-slate-500 focus:outline-none focus:border-cyan-600"
  const labelCls = "block text-[11px] font-semibold uppercase tracking-wide text-slate-400 mb-1"
  const nodeCls = "bg-slate-900 border border-slate-700/80 rounded-xl shadow-xl shadow-black/40"

  return (
    <main className="min-h-screen bg-slate-950 text-slate-100 flex flex-col">
      <header className="border-b border-slate-800 bg-slate-950/90 backdrop-blur-md sticky top-0 z-40">
        <div className="px-4 py-3 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              onClick={() => router.push("/projects")}
              className="p-2 text-slate-400 hover:text-white hover:bg-slate-800 rounded-lg transition-colors"
              aria-label="Volver a proyectos"
            >
              <ArrowLeft className="h-5 w-5" />
            </button>
            <Film className="h-6 w-6 text-cyan-400 shrink-0" />
            <div className="min-w-0">
              <h1 className="text-lg font-bold text-white leading-tight truncate">
                {projectTitle || "Estudio de producción"}
              </h1>
              <p className="text-xs text-slate-400">{projectGenre} · Estudio de producción</p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {savedSuccess && (
              <span className="hidden md:flex items-center gap-1 text-xs text-emerald-400 bg-emerald-950/50 border border-emerald-800 px-3 py-1.5 rounded-md">
                <CheckCircle2 className="h-3.5 w-3.5" /> Cambios guardados
              </span>
            )}
            <button
              onClick={handleSave}
              className="flex items-center gap-2 px-4 py-2 bg-cyan-600 hover:bg-cyan-500 text-white text-sm font-medium rounded-lg transition-colors"
            >
              <Save className="h-4 w-4" /> Guardar
            </button>
          </div>
        </div>
        <div className="border-t border-slate-800/60 px-4 py-2 flex flex-wrap items-center gap-x-6 gap-y-2 text-xs text-slate-400">
          <span className="flex items-center gap-1">
            <Clapperboard className="h-3.5 w-3.5 text-cyan-400" /> {scenes.length} clips · {formatDuration(totalSec)}
          </span>
          <span className="flex items-center gap-1">
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" /> {approvedCount} aprobados por la compuerta
          </span>
          <span className="flex items-center gap-2">
            <Lock className="h-3.5 w-3.5 text-amber-400" /> Compuerta:
            <span className="flex rounded-lg overflow-hidden border border-slate-700">
              <button
                onClick={() => setGateMode("ask")}
                className={`px-2.5 py-1 ${gateMode === "ask" ? "bg-cyan-600 text-white" : "bg-slate-800 text-slate-300"}`}
              >
                Preguntar
              </button>
              <button
                onClick={() => setGateMode("auto")}
                className={`px-2.5 py-1 ${gateMode === "auto" ? "bg-cyan-600 text-white" : "bg-slate-800 text-slate-300"}`}
              >
                Automático
              </button>
            </span>
          </span>
          <span className="flex items-center gap-1">
            <Lock className="h-3.5 w-3.5 text-amber-400" /> Motor de video: en espera (su fase)
          </span>
        </div>
      </header>

      {!loaded ? (
        <div className="flex-1 flex items-center justify-center text-slate-400 text-sm">Cargando proyecto…</div>
      ) : notFound ? (
        <div className="flex-1 flex flex-col items-center justify-center gap-4 px-4 text-center">
          <Film className="h-12 w-12 text-slate-700" />
          <p className="text-slate-300 font-medium">Este proyecto no está guardado en este navegador.</p>
          <p className="text-slate-500 text-sm max-w-md">
            Por ahora los proyectos viven en este navegador; la fase de Supabase los hará visibles desde
            cualquier equipo.
          </p>
          <button
            onClick={() => router.push("/projects")}
            className="px-5 py-2.5 bg-cyan-600 hover:bg-cyan-500 text-white text-sm font-medium rounded-lg transition-colors"
          >
            Volver a Mis Proyectos
          </button>
        </div>
      ) : (
        <div className="flex-1 flex flex-col xl:flex-row xl:min-h-0">
          {/* CHAT DEL DIRECTOR */}
          <aside className="xl:w-[380px] shrink-0 flex flex-col border-b xl:border-b-0 xl:border-r border-slate-800 bg-slate-950 order-1 xl:min-h-0">
            <div className="px-4 py-3 border-b border-slate-800/70 flex items-center gap-2">
              <MessageSquare className="h-4 w-4 text-cyan-400" />
              <h2 className="text-sm font-semibold text-white">Director</h2>
              <span className="text-[11px] text-slate-500">Conoce la biblia y los planes de este proyecto</span>
            </div>
            <div ref={chatBoxRef} className="flex-1 overflow-y-auto px-4 py-4 space-y-3 min-h-[320px] xl:min-h-0">
              {chatMessages.length === 0 ? (
                <div className="text-xs text-slate-500 leading-relaxed space-y-2">
                  <p>
                    Soy tu Director. Pídeme revisar un clip por su número, ajustar un prompt, cuidar la
                    continuidad entre escenas o preparar el plan de producción.
                  </p>
                  <p>La generación de video llega en la fase del motor; mientras, dejamos cada plan aprobado y listo.</p>
                </div>
              ) : (
                chatMessages.map((m, i) => (
                  <div key={i} className={`flex ${m.role === "user" ? "justify-end" : "justify-start"}`}>
                    <div
                      className={`max-w-[88%] px-3 py-2 rounded-2xl text-sm leading-relaxed whitespace-pre-wrap ${
                        m.role === "user"
                          ? "bg-cyan-600 text-white rounded-br-md"
                          : m.role === "system"
                            ? "bg-amber-950/60 border border-amber-800/70 text-amber-200 rounded-bl-md text-xs"
                            : "bg-slate-800/90 text-slate-100 rounded-bl-md"
                      }`}
                    >
                      {m.content}
                    </div>
                  </div>
                ))
              )}
              {chatBusy && (
                <div className="flex justify-start">
                  <div className="flex items-center gap-2 px-3 py-2 rounded-2xl rounded-bl-md bg-slate-800/90 text-slate-300 text-sm">
                    <Loader2 className="h-4 w-4 animate-spin" /> El Director está pensando…
                  </div>
                </div>
              )}
            </div>
            <div className="p-3 border-t border-slate-800/70 flex gap-2">
              <textarea
                value={chatInput}
                onChange={(e) => setChatInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault()
                    void sendChat()
                  }
                }}
                rows={2}
                placeholder="Escríbele al Director… (Enter para enviar)"
                className="flex-1 px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-sm text-white placeholder-slate-500 focus:outline-none focus:border-cyan-600 resize-none"
              />
              <button
                onClick={() => void sendChat()}
                disabled={!chatInput.trim() || chatBusy}
                className="self-end flex items-center gap-1 px-3 py-2 bg-cyan-600 hover:bg-cyan-500 disabled:opacity-50 text-white text-sm font-medium rounded-lg transition-colors"
              >
                <Send className="h-4 w-4" /> Enviar
              </button>
            </div>
          </aside>

          {/* CANVAS DE NODOS */}
          <section className="flex-1 relative overflow-hidden order-2 bg-[#0b0e13] min-h-[560px] xl:min-h-0 select-none">
            <div className="absolute top-3 left-3 z-20 bg-slate-900/85 border border-slate-700 rounded-lg px-3 py-2 text-[11px] text-slate-400 backdrop-blur">
              Arrastra un nodo por su barra de título · arrastra el fondo para desplazar el lienzo
            </div>
            <div className="absolute top-3 right-3 z-20 flex items-center gap-1 bg-slate-900/85 border border-slate-700 rounded-lg p-1 backdrop-blur">
              <button
                onClick={() => setScale((s) => Math.max(0.35, +(s - 0.1).toFixed(2)))}
                className="p-1.5 text-slate-300 hover:text-white hover:bg-slate-700 rounded"
                aria-label="Alejar"
              >
                <Minus className="h-4 w-4" />
              </button>
              <span className="text-[11px] text-slate-300 w-10 text-center">{Math.round(scale * 100)}%</span>
              <button
                onClick={() => setScale((s) => Math.min(1.6, +(s + 0.1).toFixed(2)))}
                className="p-1.5 text-slate-300 hover:text-white hover:bg-slate-700 rounded"
                aria-label="Acercar"
              >
                <Plus className="h-4 w-4" />
              </button>
              <button
                onClick={() => {
                  setScale(0.85)
                  setPan({ x: 10, y: 10 })
                }}
                className="p-1.5 text-slate-300 hover:text-white hover:bg-slate-700 rounded"
                aria-label="Encuadrar"
              >
                <Maximize2 className="h-4 w-4" />
              </button>
            </div>

            <div className="absolute inset-0 cursor-grab active:cursor-grabbing" onPointerDown={startPan}>
              <div
                className="absolute origin-top-left"
                style={{
                  transform: `translate(${pan.x}px, ${pan.y}px) scale(${scale})`,
                  width: 4000,
                  height: 3000,
                  backgroundImage: "radial-gradient(circle, rgba(148,163,184,0.18) 1.2px, transparent 1.2px)",
                  backgroundSize: "26px 26px",
                }}
              >
                <svg className="absolute inset-0 pointer-events-none" width={4000} height={3000}>
                  {edges.map(([a, b]) => (
                    <path key={`${a}-${b}`} d={wirePath(a, b)} fill="none" stroke="#0891b2" strokeWidth={2.5} opacity={0.85} />
                  ))}
                </svg>

                {nodeShell(
                  "guion",
                  "bg-cyan-800",
                  <FileText className="h-4 w-4 text-white" />,
                  "GUION",
                  <>
                    {logline ? (
                      <p className="text-[11px] text-slate-300 italic line-clamp-3">{logline}</p>
                    ) : (
                      <p className="text-[11px] text-slate-500">Sin logline</p>
                    )}
                    <p className="text-[11px] text-slate-500 mt-1.5">
                      {scriptText ? `${scriptText.length} caracteres cargados` : "Sin guion cargado"}
                    </p>
                  </>,
                  { noInput: true },
                )}

                {nodeShell(
                  "biblia",
                  "bg-purple-800",
                  <BookOpen className="h-4 w-4 text-white" />,
                  "BIBLIA",
                  <>
                    <p className="text-[11px] text-slate-300">
                      {characters.length} personajes · {locations.length} locaciones
                    </p>
                    <p className="text-[11px] text-slate-500 mt-1">
                      Continuidad {continuityBible ? "definida" : "sin definir"}
                    </p>
                    {characters.slice(0, 3).map((c) => (
                      <p key={c.id} className="text-[11px] text-slate-400 mt-1 truncate">
                        • {c.name}
                        {c.role ? ` — ${c.role}` : ""}
                      </p>
                    ))}
                  </>,
                )}

                {scenes.map((s) => {
                  const names = presentNames(s)
                  return (
                    <div key={s.id}>
                      {nodeShell(
                        s.id,
                        s.approved ? "bg-emerald-800" : "bg-slate-700",
                        <Clapperboard className="h-4 w-4 text-white" />,
                        `CLIP ${s.number}`,
                        <>
                          <p className="text-xs font-semibold text-slate-100 line-clamp-2">{s.slugline || s.title}</p>
                          {s.summary && <p className="text-[11px] text-slate-400 mt-1 line-clamp-2">{s.summary}</p>}
                          {s.prompt && (
                            <p className="text-[10px] text-slate-500 font-mono mt-1.5 line-clamp-2">{s.prompt}</p>
                          )}
                          <div className="flex items-center justify-between mt-2">
                            <span className="flex items-center gap-1 text-[11px] text-slate-400">
                              <Clock className="h-3 w-3" /> {s.durationSec || 6}s
                              {names.length > 0 ? ` · ${names.length} pers.` : ""}
                            </span>
                            {s.approved ? (
                              <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-600/25 text-emerald-300 font-semibold">
                                APROBADO
                              </span>
                            ) : (
                              <span className="text-[10px] px-2 py-0.5 rounded-full bg-slate-800 text-slate-400">
                                PENDIENTE
                              </span>
                            )}
                          </div>
                        </>,
                      )}
                    </div>
                  )
                })}

                {nodeShell(
                  "motor",
                  "bg-amber-700",
                  <Lock className="h-4 w-4 text-white" />,
                  "MOTOR",
                  <p className="text-[11px] text-slate-300">
                    Generación de video en espera: se conecta en su fase, solo para clips aprobados. Sin
                    generación simulada.
                  </p>,
                  { noOutput: true },
                )}

                {scenes.length === 0 && (
                  <div
                    className="absolute text-[12px] text-slate-500 max-w-[300px] leading-relaxed"
                    style={{ left: 380, top: 320 }}
                  >
                    Este proyecto no tiene clips: el flujo va directo de la Biblia al Motor. Sube el guion
                    desde el nodo GUION o agrega un clip abajo. Si en la lista viste este mismo título con
                    clips, abriste su copia vacía (el duplicado).
                  </div>
                )}
              </div>
            </div>

            <div className="absolute bottom-3 left-3 z-20 flex gap-2 bg-slate-900/85 border border-slate-700 rounded-lg p-2 backdrop-blur">
              <input
                value={newSceneTitle}
                onChange={(e) => setNewSceneTitle(e.target.value)}
                placeholder="Título del nuevo clip"
                className="w-52 px-3 py-1.5 bg-slate-800 border border-slate-700 rounded-md text-sm text-white placeholder-slate-500 focus:outline-none focus:border-cyan-600"
              />
              <button
                onClick={handleAddScene}
                disabled={!newSceneTitle.trim()}
                className="flex items-center gap-1 px-3 py-1.5 bg-slate-800 hover:bg-slate-700 disabled:opacity-50 text-white text-sm rounded-md border border-slate-600 transition-colors"
              >
                <Plus className="h-4 w-4" /> Nodo clip
              </button>
            </div>
          </section>

          {/* INSPECTOR DEL NODO */}
          <aside className="xl:w-[400px] shrink-0 xl:overflow-y-auto border-t xl:border-t-0 xl:border-l border-slate-800 p-4 bg-slate-950 order-3">
            {selection.kind === "guion" ? (
              <div className="space-y-4">
                <h3 className="flex items-center gap-2 text-sm font-semibold text-white">
                  <FileText className="h-4 w-4 text-cyan-400" /> Inspector · Guion
                </h3>
                <div className={`${nodeCls} p-4 space-y-3`}>
                  <div>
                    <label className={labelCls}>Título</label>
                    <p className="text-sm text-white">{projectTitle}</p>
                  </div>
                  <div>
                    <label className={labelCls}>Género</label>
                    <p className="text-sm text-slate-300">{projectGenre || "Sin género"}</p>
                  </div>
                  {logline && (
                    <div>
                      <label className={labelCls}>Logline</label>
                      <p className="text-sm text-slate-300 italic">{logline}</p>
                    </div>
                  )}
                  <div>
                    <label className={labelCls}>Guion cargado</label>
                    {scriptText ? (
                      <pre className="text-[11px] leading-relaxed text-slate-400 whitespace-pre-wrap font-mono bg-slate-950/70 border border-slate-800 rounded-lg p-3 max-h-80 overflow-y-auto">
                        {scriptText.slice(0, 3000)}
                      </pre>
                    ) : (
                      <p className="text-xs text-slate-500">Este proyecto no trae guion cargado.</p>
                    )}
                  </div>
                  <button
                    onClick={() => router.push(`/projects/${projectId}/script`)}
                    className="w-full flex items-center justify-center gap-2 px-4 py-2.5 bg-cyan-600 hover:bg-cyan-500 text-white text-sm font-medium rounded-lg transition-colors"
                  >
                    <Sparkles className="h-4 w-4" /> Generar desde guion
                  </button>
                </div>
              </div>
            ) : selection.kind === "biblia" ? (
              <div className="space-y-4">
                <h3 className="flex items-center gap-2 text-sm font-semibold text-white">
                  <BookOpen className="h-4 w-4 text-purple-400" /> Inspector · Biblia
                </h3>
                <div className={`${nodeCls} p-4 space-y-4`}>
                  <div>
                    <label className={labelCls}>Biblia de continuidad</label>
                    <textarea
                      value={continuityBible}
                      onChange={(e) => setContinuityBible(e.target.value)}
                      rows={6}
                      placeholder="Reglas de continuidad: vestuario, peinado, props, luz…"
                      className={inputCls}
                    />
                  </div>
                  <div>
                    <p className="flex items-center gap-2 text-xs font-semibold text-slate-300 mb-2">
                      <Users className="h-3.5 w-3.5 text-purple-400" /> Personajes ({characters.length})
                    </p>
                    {characters.length === 0 ? (
                      <p className="text-xs text-slate-500">Sin personajes: llegan con el desglose del guion.</p>
                    ) : (
                      <ul className="space-y-3">
                        {characters.map((c) => (
                          <li key={c.id} className="border-b border-slate-800/70 pb-3 last:border-0 last:pb-0">
                            <p className="text-sm font-medium text-white">{c.name}</p>
                            {c.role && <p className="text-xs text-cyan-300">{c.role}</p>}
                            {c.appearance && <p className="text-xs text-slate-400 mt-1">{c.appearance}</p>}
                            {c.wardrobe && <p className="text-xs text-slate-500 mt-0.5">Vestuario: {c.wardrobe}</p>}
                            {c.voice_type && <p className="text-xs text-slate-500 mt-0.5">Voz: {c.voice_type}</p>}
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                  <div>
                    <p className="flex items-center gap-2 text-xs font-semibold text-slate-300 mb-2">
                      <MapPin className="h-3.5 w-3.5 text-emerald-400" /> Locaciones ({locations.length})
                    </p>
                    {locations.length === 0 ? (
                      <p className="text-xs text-slate-500">Sin locaciones registradas en la biblia.</p>
                    ) : (
                      <ul className="space-y-3">
                        {locations.map((l, i) => (
                          <li key={`${l.name}-${i}`} className="border-b border-slate-800/70 pb-3 last:border-0 last:pb-0">
                            <p className="text-sm font-medium text-white">
                              {l.name}
                              {l.time_of_day ? <span className="text-slate-400 font-normal"> · {l.time_of_day}</span> : null}
                            </p>
                            {l.description && <p className="text-xs text-slate-400 mt-1">{l.description}</p>}
                            {l.lighting && <p className="text-xs text-slate-500 mt-0.5">Luz: {l.lighting}</p>}
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                  <button
                    onClick={handleSave}
                    className="w-full flex items-center justify-center gap-2 px-4 py-2.5 bg-cyan-600 hover:bg-cyan-500 text-white text-sm font-medium rounded-lg transition-colors"
                  >
                    <Save className="h-4 w-4" /> Guardar biblia
                  </button>
                </div>
              </div>
            ) : (
              <>
                <h3 className="flex items-center gap-2 text-sm font-semibold text-white mb-3">
                  <Camera className="h-4 w-4 text-cyan-400" /> Inspector del clip
                </h3>
                {!selected ? (
                  <div className={`${nodeCls} p-6 text-center text-sm text-slate-400`}>
                    Selecciona un nodo del lienzo para ver y editar su producción.
                  </div>
                ) : (
                  <div className="space-y-4">
                    <div className={`${nodeCls} border-t-4 ${selected.approved ? "border-t-emerald-500" : "border-t-amber-500"} p-4`}>
                      <p className="flex items-center gap-2 text-sm font-semibold text-white mb-1">
                        <ShieldCheck className="h-4 w-4 text-emerald-400" /> Compuerta de autorización
                      </p>
                      <p className="text-xs text-slate-400 mb-3">
                        Modo {gateMode === "ask" ? "Preguntar" : "Automático"}: sin aprobación, el motor no
                        generará este clip en su fase.
                      </p>
                      {selected.approved ? (
                        <div className="flex items-center gap-2">
                          <span className="flex items-center gap-1 text-xs text-emerald-300 bg-emerald-950/60 border border-emerald-800 px-3 py-1.5 rounded-md">
                            <CheckCircle2 className="h-3.5 w-3.5" /> Plan aprobado
                          </span>
                          <button
                            onClick={() => updateScene(selected.id, { approved: false })}
                            className="text-xs text-slate-400 hover:text-white underline"
                          >
                            Quitar aprobación
                          </button>
                        </div>
                      ) : (
                        <button
                          onClick={() => updateScene(selected.id, { approved: true })}
                          className="px-4 py-2 bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-medium rounded-lg transition-colors"
                        >
                          Aprobar plan de este clip
                        </button>
                      )}
                    </div>

                    <div className={`${nodeCls} p-4 space-y-4`}>
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-white truncate">
                            Clip #{selected.number} — {selected.title}
                          </p>
                          {selected.slugline && <p className="text-xs text-cyan-300 truncate">{selected.slugline}</p>}
                        </div>
                        <button
                          onClick={() => handleDeleteScene(selected.id)}
                          className="p-2 text-slate-500 hover:text-red-400 hover:bg-slate-800 rounded-lg transition-colors"
                          aria-label="Eliminar clip"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>

                      <div>
                        <label className={labelCls}>Guion de producción</label>
                        <pre className="text-[11px] leading-relaxed text-slate-300 whitespace-pre-wrap font-mono bg-slate-950/70 border border-slate-800 rounded-lg p-3 max-h-72 overflow-y-auto">
                          {buildProductionScript(selected)}
                        </pre>
                      </div>

                      <div>
                        <label className={labelCls}>Prompt de generación</label>
                        <textarea
                          value={selected.prompt}
                          onChange={(e) => updateScene(selected.id, { prompt: e.target.value })}
                          rows={4}
                          className={inputCls}
                        />
                      </div>

                      <div className="grid grid-cols-2 gap-3">
                        <div>
                          <label className={labelCls}>Plano</label>
                          <input
                            value={selectedCamera.shot_type}
                            onChange={(e) => updateScene(selected.id, { camera: { ...selectedCamera, shot_type: e.target.value } })}
                            className={inputCls}
                          />
                        </div>
                        <div>
                          <label className={labelCls}>Movimiento</label>
                          <input
                            value={selectedCamera.movement}
                            onChange={(e) => updateScene(selected.id, { camera: { ...selectedCamera, movement: e.target.value } })}
                            className={inputCls}
                          />
                        </div>
                        <div>
                          <label className={labelCls}>Duración (s)</label>
                          <input
                            type="number"
                            min={1}
                            max={60}
                            value={selected.durationSec}
                            onChange={(e) => updateScene(selected.id, { durationSec: Number(e.target.value) || 6 })}
                            className={inputCls}
                          />
                        </div>
                        <div>
                          <label className={labelCls}>Mood</label>
                          <input
                            value={selected.mood || ""}
                            onChange={(e) => updateScene(selected.id, { mood: e.target.value })}
                            className={inputCls}
                          />
                        </div>
                      </div>

                      <div>
                        <label className={labelCls}>Intención visual</label>
                        <textarea
                          value={selected.visual_intention || ""}
                          onChange={(e) => updateScene(selected.id, { visual_intention: e.target.value })}
                          rows={2}
                          className={inputCls}
                        />
                      </div>
                      <div>
                        <label className={labelCls}>Intención verbal</label>
                        <textarea
                          value={selected.verbal_intention || ""}
                          onChange={(e) => updateScene(selected.id, { verbal_intention: e.target.value })}
                          rows={2}
                          className={inputCls}
                        />
                      </div>
                      <div>
                        <label className={labelCls}>Continuidad de vestuario</label>
                        <textarea
                          value={selected.wardrobe_continuity || ""}
                          onChange={(e) => updateScene(selected.id, { wardrobe_continuity: e.target.value })}
                          rows={2}
                          className={inputCls}
                        />
                      </div>
                      <div className="grid grid-cols-2 gap-3">
                        <div>
                          <label className={labelCls}>Continuidad entra</label>
                          <textarea
                            value={selected.continuity_in || ""}
                            onChange={(e) => updateScene(selected.id, { continuity_in: e.target.value })}
                            rows={2}
                            className={inputCls}
                          />
                        </div>
                        <div>
                          <label className={labelCls}>Continuidad sale</label>
                          <textarea
                            value={selected.continuity_out || ""}
                            onChange={(e) => updateScene(selected.id, { continuity_out: e.target.value })}
                            rows={2}
                            className={inputCls}
                          />
                        </div>
                      </div>

                      <button
                        onClick={handleSave}
                        className="w-full flex items-center justify-center gap-2 px-4 py-2.5 bg-cyan-600 hover:bg-cyan-500 text-white text-sm font-medium rounded-lg transition-colors"
                      >
                        <Save className="h-4 w-4" /> Guardar cambios del proyecto
                      </button>
                    </div>
                  </div>
                )}
              </>
            )}
          </aside>
        </div>
      )}
    </main>
  )
}
