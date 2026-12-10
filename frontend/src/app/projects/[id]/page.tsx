"use client"

import { useState, useEffect } from "react"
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
  Trash2,
  Clapperboard,
  Camera,
  Lock,
  FileText,
  ShieldCheck,
  Workflow,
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

const emptyCamera = {
  shot_type: "",
  movement: "",
  transition_in: "",
  transition_out: "",
  lens_mood: "",
}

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
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [savedSuccess, setSavedSuccess] = useState(false)
  const [newSceneTitle, setNewSceneTitle] = useState("")
  const [gateMode, setGateMode] = useState<"ask" | "auto">("ask")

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
      setSelectedId(mappedScenes[0]?.id || null)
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

  const selected = scenes.find((s) => s.id === selectedId) || scenes[0] || null
  const selectedCamera = selected?.camera || emptyCamera
  const totalSec = scenes.reduce((sum, s) => sum + (Number(s.durationSec) || 0), 0)
  const approvedCount = scenes.filter((s) => s.approved).length

  const updateScene = (id: string, patch: Partial<Scene>) => {
    setScenes((prev) =>
      prev.map((s) => (s.id === id ? { ...s, ...patch, production_script: undefined } : s)),
    )
  }

  const handleSave = () => {
    try {
      const stored = localStorage.getItem("video_ia_projects")
      const projects = stored ? JSON.parse(stored) : []
      if (Array.isArray(projects)) {
        const idx = projects.findIndex((p: any) => String(p.id) === String(projectId))
        if (idx >= 0) {
          projects[idx] = {
            ...projects[idx],
            title: projectTitle,
            genre: projectGenre,
            logline,
            continuity_bible: continuityBible,
            gate_mode: gateMode,
            script: scriptText,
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
          }
          localStorage.setItem("video_ia_projects", JSON.stringify(projects))
        }
      }
    } catch (e) {
      console.warn("No se pudo guardar localmente", e)
    }
    setSavedSuccess(true)
    setTimeout(() => setSavedSuccess(false), 2500)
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
    setScenes((prev) => [...prev, scene])
    setSelectedId(scene.id)
    setNewSceneTitle("")
  }

  const handleDeleteScene = (id: string) => {
    setScenes((prev) => {
      const next = prev.filter((s) => s.id !== id)
      if (selectedId === id) setSelectedId(next[0]?.id || null)
      return next
    })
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
        <div className="flex-1 flex flex-col lg:flex-row lg:min-h-0">
          <aside className="lg:w-[300px] shrink-0 lg:overflow-y-auto border-b lg:border-b-0 lg:border-r border-slate-800 p-4 space-y-4 bg-slate-950 order-2 lg:order-1">
            <div className={`${nodeCls} border-t-4 border-t-cyan-500 p-4`}>
              <h3 className="flex items-center gap-2 text-sm font-semibold text-white mb-2">
                <FileText className="h-4 w-4 text-cyan-400" /> Nodo Guion
              </h3>
              {logline && <p className="text-xs text-slate-300 italic mb-2">{logline}</p>}
              {scriptText ? (
                <p className="text-[11px] text-slate-500 leading-relaxed line-clamp-6">{scriptText.slice(0, 600)}</p>
              ) : (
                <p className="text-xs text-slate-500">Este proyecto no trae guion cargado.</p>
              )}
              <button
                onClick={() => router.push(`/projects/${projectId}/script`)}
                className="mt-3 flex items-center gap-2 px-3 py-2 bg-slate-800 hover:bg-slate-700 text-white text-xs font-medium rounded-lg border border-slate-700 transition-colors"
              >
                <Sparkles className="h-3.5 w-3.5" /> Generar desde guion
              </button>
            </div>

            <div className={`${nodeCls} border-t-4 border-t-purple-500 p-4`}>
              <h3 className="flex items-center gap-2 text-sm font-semibold text-white mb-3">
                <BookOpen className="h-4 w-4 text-purple-400" /> Nodo Biblia
              </h3>
              <label className={labelCls}>Biblia de continuidad</label>
              <textarea
                value={continuityBible}
                onChange={(e) => setContinuityBible(e.target.value)}
                rows={6}
                placeholder="Reglas de continuidad: vestuario, peinado, props, luz…"
                className={inputCls}
              />
              <div className="mt-4">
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
              <div className="mt-4">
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
            </div>
          </aside>

          <section
            className="flex-1 lg:overflow-y-auto order-1 lg:order-2 bg-slate-900/40"
            style={{
              backgroundImage: "radial-gradient(circle, rgba(148,163,184,0.16) 1px, transparent 1px)",
              backgroundSize: "22px 22px",
            }}
          >
            <div className="p-6 max-w-[580px] mx-auto">
              <p className="flex items-center justify-center gap-2 text-[11px] font-semibold uppercase tracking-widest text-slate-400 mb-5">
                <Workflow className="h-4 w-4 text-cyan-400" /> Flujo de producción
              </p>

              {scenes.length === 0 ? (
                <div className={`${nodeCls} border-dashed p-6 text-center`}>
                  <p className="text-sm text-slate-300 font-medium mb-1">El flujo está vacío</p>
                  <p className="text-xs text-slate-500">
                    Este proyecto no tiene clips: sube su guion desde el Nodo Guion o agrega el primer clip
                    abajo. Si en la lista viste este mismo título con clips, abriste su copia vacía (el
                    duplicado).
                  </p>
                </div>
              ) : (
                scenes.map((s, idx) => {
                  const names = presentNames(s)
                  const isActive = selected?.id === s.id
                  return (
                    <div key={s.id}>
                      {idx > 0 && <div className="w-px h-7 bg-cyan-700/70 mx-auto" />}
                      <button
                        onClick={() => setSelectedId(s.id)}
                        className={`w-full text-left ${nodeCls} p-4 transition-all ${
                          isActive ? "ring-2 ring-cyan-500 border-cyan-600" : "hover:border-slate-500"
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2 mb-1.5">
                          <span className="font-mono text-xs font-bold text-cyan-400">CLIP {s.number}</span>
                          <span className="flex items-center gap-2">
                            <span className="flex items-center gap-1 text-[11px] text-slate-400">
                              <Clock className="h-3 w-3" /> {s.durationSec || 6}s
                            </span>
                            {s.approved ? (
                              <span className="text-[11px] px-2 py-0.5 rounded-full bg-emerald-600/20 text-emerald-300 font-medium">
                                Aprobado
                              </span>
                            ) : (
                              <span className="text-[11px] px-2 py-0.5 rounded-full bg-slate-800 text-slate-300">Pendiente</span>
                            )}
                          </span>
                        </div>
                        <p className="text-sm font-semibold text-white">{s.slugline || s.title}</p>
                        {s.summary && <p className="text-xs text-slate-400 mt-1 line-clamp-2">{s.summary}</p>}
                        {s.prompt && <p className="text-[11px] text-slate-500 font-mono mt-2 line-clamp-3">{s.prompt}</p>}
                        {names.length > 0 && (
                          <p className="flex items-center gap-1 text-[11px] text-slate-400 mt-2">
                            <Users className="h-3 w-3" /> {names.join(", ")}
                          </p>
                        )}
                      </button>
                    </div>
                  )
                })
              )}

              <div className="w-px h-7 bg-cyan-700/70 mx-auto" />
              <div className={`${nodeCls} border-t-4 border-t-amber-500 p-4 text-center`}>
                <p className="flex items-center justify-center gap-2 text-sm font-semibold text-white">
                  <Lock className="h-4 w-4 text-amber-400" /> Nodo Motor
                </p>
                <p className="text-xs text-slate-400 mt-1">
                  Generación de video en espera: se conecta en la fase del motor, solo para clips aprobados
                  por la compuerta. Sin generación simulada.
                </p>
              </div>

              <div className="flex gap-2 mt-6">
                <input
                  value={newSceneTitle}
                  onChange={(e) => setNewSceneTitle(e.target.value)}
                  placeholder="Título del nuevo clip"
                  className={inputCls}
                />
                <button
                  onClick={handleAddScene}
                  disabled={!newSceneTitle.trim()}
                  className="shrink-0 flex items-center gap-1 px-3 py-2 bg-slate-800 hover:bg-slate-700 disabled:opacity-50 text-white text-sm rounded-lg border border-slate-700 transition-colors"
                >
                  <Plus className="h-4 w-4" /> Clip
                </button>
              </div>
            </div>
          </section>

          <aside className="lg:w-[400px] shrink-0 lg:overflow-y-auto border-t lg:border-t-0 lg:border-l border-slate-800 p-4 bg-slate-950 order-3">
            <h3 className="flex items-center gap-2 text-sm font-semibold text-white mb-3">
              <Camera className="h-4 w-4 text-cyan-400" /> Inspector del clip
            </h3>
            {!selected ? (
              <div className={`${nodeCls} p-6 text-center text-sm text-slate-400`}>
                Selecciona un nodo del flujo para ver y editar su producción.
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
          </aside>
        </div>
      )}
    </main>
  )
}
