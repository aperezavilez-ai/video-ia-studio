"use client"

import { useState, useEffect } from "react"
import { useParams, useRouter } from "next/navigation"
import {
  Film,
  ArrowLeft,
  Save,
  CheckCircle2,
  Sparkles,
  Video,
  Users,
  MapPin,
  BookOpen,
  Clock,
  Plus,
  Trash2,
  Clapperboard,
  Camera,
  Lock,
} from "lucide-react"

interface Scene {
  id: string
  number: number
  title: string
  prompt: string
  status: "pending" | "generating" | "completed"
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
      if (typeof found.script === "string") setScriptText(found.script)
      const mappedScenes: Scene[] = Array.isArray(found.scenes)
        ? found.scenes.map((s: any, idx: number) => ({
            id: String(s.id || `s${idx + 1}`),
            number: Number(s.number || idx + 1),
            title: s.title || `Clip ${idx + 1}`,
            prompt: s.prompt || "",
            status: s.status || "pending",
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
            script: scriptText,
            scenes: scenes.map((s) => ({
              id: s.id,
              number: s.number,
              title: s.title,
              prompt: s.prompt,
              status: s.status,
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

  return (
    <main className="min-h-screen bg-slate-950 text-slate-100 flex flex-col">
      <header className="border-b border-slate-800 bg-slate-950/80 backdrop-blur-md sticky top-0 z-40">
        <div className="container mx-auto px-4 py-3 flex items-center justify-between gap-3">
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
                {projectTitle || "Panel de producción"}
              </h1>
              <p className="text-xs text-slate-400">
                {projectGenre} · Panel de producción
              </p>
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
              className="flex items-center gap-2 px-4 py-2 bg-slate-800 hover:bg-slate-700 text-white text-sm font-medium rounded-lg transition-colors border border-slate-700"
            >
              <Save className="h-4 w-4" /> Guardar
            </button>
            <button
              onClick={() => router.push(`/projects/${projectId}/script`)}
              className="hidden md:flex items-center gap-2 px-4 py-2 bg-cyan-600 hover:bg-cyan-500 text-white text-sm font-medium rounded-lg transition-colors"
            >
              <Sparkles className="h-4 w-4" /> Generar desde guion
            </button>
          </div>
        </div>
        <div className="border-t border-slate-800/60">
          <div className="container mx-auto px-4 py-2 flex flex-wrap gap-x-6 gap-y-1 text-xs text-slate-400">
            <span className="flex items-center gap-1">
              <Clapperboard className="h-3.5 w-3.5 text-cyan-400" /> {scenes.length} clips
            </span>
            <span className="flex items-center gap-1">
              <Clock className="h-3.5 w-3.5 text-cyan-400" /> Duración estimada {formatDuration(totalSec)}
            </span>
            <span className="flex items-center gap-1">
              <Users className="h-3.5 w-3.5 text-cyan-400" /> {characters.length} personajes en biblia
            </span>
            <span className="flex items-center gap-1">
              <Lock className="h-3.5 w-3.5 text-amber-400" /> Generación de video: en espera (fase del motor)
            </span>
          </div>
        </div>
      </header>

      {!loaded ? (
        <div className="flex-1 flex items-center justify-center text-slate-400 text-sm">
          Cargando proyecto…
        </div>
      ) : notFound ? (
        <div className="flex-1 flex flex-col items-center justify-center gap-4 px-4 text-center">
          <Film className="h-12 w-12 text-slate-700" />
          <p className="text-slate-300 font-medium">Este proyecto no está guardado en este navegador.</p>
          <p className="text-slate-500 text-sm max-w-md">
            Los proyectos de Cinema IA Studio se guardan localmente por ahora; la fase de Supabase los hará
            visibles desde cualquier equipo.
          </p>
          <button
            onClick={() => router.push("/projects")}
            className="px-5 py-2.5 bg-cyan-600 hover:bg-cyan-500 text-white text-sm font-medium rounded-lg transition-colors"
          >
            Volver a Mis Proyectos
          </button>
        </div>
      ) : (
        <div className="flex-1 container mx-auto px-4 py-6 grid gap-6 lg:grid-cols-[280px_minmax(0,1fr)_400px]">
          {/* BIBLIA */}
          <aside className="space-y-6 order-2 lg:order-1">
            <section className="bg-slate-900/60 border border-slate-800 rounded-xl p-4">
              <h3 className="flex items-center gap-2 text-sm font-semibold text-white mb-3">
                <BookOpen className="h-4 w-4 text-cyan-400" /> Biblia del proyecto
              </h3>
              {logline && <p className="text-xs text-slate-300 italic mb-3">{logline}</p>}
              <label className={labelCls}>Biblia de continuidad</label>
              <textarea
                value={continuityBible}
                onChange={(e) => setContinuityBible(e.target.value)}
                rows={6}
                placeholder="Reglas de continuidad: vestuario, peinado, props, luz…"
                className={inputCls}
              />
            </section>

            <section className="bg-slate-900/60 border border-slate-800 rounded-xl p-4">
              <h3 className="flex items-center gap-2 text-sm font-semibold text-white mb-3">
                <Users className="h-4 w-4 text-purple-400" /> Personajes ({characters.length})
              </h3>
              {characters.length === 0 ? (
                <p className="text-xs text-slate-500">
                  Sin personajes en la biblia. Llegan con el desglose del guion.
                </p>
              ) : (
                <ul className="space-y-3">
                  {characters.map((c) => (
                    <li key={c.id} className="border-b border-slate-800/70 pb-3 last:border-0 last:pb-0">
                      <p className="text-sm font-medium text-white">{c.name}</p>
                      {c.role && <p className="text-xs text-cyan-300">{c.role}</p>}
                      {c.appearance && <p className="text-xs text-slate-400 mt-1">{c.appearance}</p>}
                      {c.wardrobe && (
                        <p className="text-xs text-slate-500 mt-0.5">Vestuario: {c.wardrobe}</p>
                      )}
                      {c.voice_type && (
                        <p className="text-xs text-slate-500 mt-0.5">Voz: {c.voice_type}</p>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section className="bg-slate-900/60 border border-slate-800 rounded-xl p-4">
              <h3 className="flex items-center gap-2 text-sm font-semibold text-white mb-3">
                <MapPin className="h-4 w-4 text-emerald-400" /> Locaciones ({locations.length})
              </h3>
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
                      {l.atmosphere && <p className="text-xs text-slate-500 mt-0.5">Atmósfera: {l.atmosphere}</p>}
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </aside>

          {/* CLIPS */}
          <section className="order-1 lg:order-2">
            <h3 className="flex items-center gap-2 text-sm font-semibold text-white mb-3">
              <Video className="h-4 w-4 text-cyan-400" /> Clips del proyecto
            </h3>
            {scenes.length === 0 ? (
              <div className="bg-slate-900/60 border border-slate-800 rounded-xl p-6 text-center">
                <p className="text-sm text-slate-400 mb-2">Este proyecto aún no tiene clips.</p>
                <p className="text-xs text-slate-500">
                  Sube el guion desde «Generar desde guion» o agrega el primer clip abajo.
                </p>
              </div>
            ) : (
              <ul className="space-y-2">
                {scenes.map((s) => {
                  const names = presentNames(s)
                  const isActive = selected?.id === s.id
                  return (
                    <li key={s.id}>
                      <button
                        onClick={() => setSelectedId(s.id)}
                        className={`w-full text-left p-3 rounded-xl border transition-colors ${
                          isActive
                            ? "bg-cyan-600/10 border-cyan-600/50"
                            : "bg-slate-900/60 border-slate-800 hover:border-slate-600"
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-sm font-medium text-white truncate">
                            <span className="text-cyan-400 font-mono text-xs mr-2">#{s.number}</span>
                            {s.slugline || s.title}
                          </span>
                          <span className="shrink-0 text-[11px] px-2 py-0.5 rounded-full bg-slate-800 text-slate-300">
                            Pendiente
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mt-1.5 text-[11px] text-slate-400">
                          <span className="flex items-center gap-1">
                            <Clock className="h-3 w-3" /> {s.durationSec || 6}s
                          </span>
                          {s.mood && <span>{s.mood}</span>}
                          {names.length > 0 && (
                            <span className="flex items-center gap-1">
                              <Users className="h-3 w-3" /> {names.join(", ")}
                            </span>
                          )}
                        </div>
                        {s.summary && (
                          <p className="text-xs text-slate-500 mt-1 line-clamp-2">{s.summary}</p>
                        )}
                      </button>
                    </li>
                  )
                })}
              </ul>
            )}

            <div className="flex gap-2 mt-4">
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
          </section>

          {/* DETALLE DEL CLIP */}
          <section className="order-3">
            <h3 className="flex items-center gap-2 text-sm font-semibold text-white mb-3">
              <Camera className="h-4 w-4 text-cyan-400" /> Detalle del clip
            </h3>
            {!selected ? (
              <div className="bg-slate-900/60 border border-slate-800 rounded-xl p-6 text-center text-sm text-slate-400">
                Selecciona un clip para ver y editar su producción.
              </div>
            ) : (
              <div className="bg-slate-900/60 border border-slate-800 rounded-xl p-4 space-y-4">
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
                      onChange={(e) =>
                        updateScene(selected.id, {
                          camera: { ...selectedCamera, shot_type: e.target.value },
                        })
                      }
                      className={inputCls}
                    />
                  </div>
                  <div>
                    <label className={labelCls}>Movimiento</label>
                    <input
                      value={selectedCamera.movement}
                      onChange={(e) =>
                        updateScene(selected.id, {
                          camera: { ...selectedCamera, movement: e.target.value },
                        })
                      }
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
                      onChange={(e) =>
                        updateScene(selected.id, { durationSec: Number(e.target.value) || 6 })
                      }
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

                <div className="border-t border-slate-800 pt-4">
                  <button
                    disabled
                    className="w-full flex items-center justify-center gap-2 px-4 py-2.5 bg-slate-800/60 text-slate-400 text-sm font-medium rounded-lg border border-slate-700/60 cursor-not-allowed"
                  >
                    <Lock className="h-4 w-4" /> Generar video — llega con la fase del motor
                  </button>
                  <p className="text-[11px] text-slate-500 mt-2 text-center">
                    Sin generación simulada: este botón se activa cuando el motor real esté conectado.
                  </p>
                </div>

                <button
                  onClick={handleSave}
                  className="w-full flex items-center justify-center gap-2 px-4 py-2.5 bg-cyan-600 hover:bg-cyan-500 text-white text-sm font-medium rounded-lg transition-colors"
                >
                  <Save className="h-4 w-4" /> Guardar cambios del proyecto
                </button>
              </div>
            )}
          </section>
        </div>
      )}
    </main>
  )
}
