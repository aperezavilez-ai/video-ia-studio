"use client"

import { useState, useEffect, useRef } from "react"
import { useParams, useRouter } from "next/navigation"
import {
  Film,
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
  ShieldCheck,
  Send,
  Loader2,
  ChevronDown,
  Clapperboard,
  Camera,
  Lock,
  FileText,
  Image as ImageIcon,
  User,
  Upload,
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
  video_url?: string
  job_status?: string
}

interface Character {
  id: string
  name: string
  role: string
  prompt: string
  appearance?: string
  wardrobe?: string
  voice_type?: string
  image?: string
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

type Selection =
  | { kind: "guion" }
  | { kind: "biblia" }
  | { kind: "clip"; id: string }
  | { kind: "character"; id: string }

type Pos = { x: number; y: number }

const emptyCamera = {
  shot_type: "",
  movement: "",
  transition_in: "",
  transition_out: "",
  lens_mood: "",
}

const NODE_W = 208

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

function defaultPos(id: string, scenes: Scene[], characters: Character[]): Pos {
  if (id === "guion") return { x: 40, y: 40 }
  if (id === "biblia") return { x: 40, y: 300 }
  if (id.startsWith("char:")) {
    const cid = id.slice(5)
    const i = Math.max(0, characters.findIndex((c) => c.id === cid))
    return { x: 300 + i * 232, y: 40 }
  }
  if (id === "motor") {
    const rows = Math.max(1, Math.ceil(scenes.length / 6))
    return { x: 40, y: 560 + rows * 250 }
  }
  const idx = scenes.findIndex((s) => s.id === id)
  const i = idx >= 0 ? idx : 0
  return { x: 40 + (i % 6) * 232, y: 560 + Math.floor(i / 6) * 250 }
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
  const [refUploading, setRefUploading] = useState(false)
  const [refError, setRefError] = useState("")
  const [produceMsg, setProduceMsg] = useState("")
  const [producing, setProducing] = useState(false)
  const chatBoxRef = useRef<HTMLDivElement | null>(null)
  const [viewTab, setViewTab] = useState<"canvas" | "tablero">("canvas")

  const [positions, setPositions] = useState<Record<string, Pos>>({})
  const [scale, setScale] = useState(0.8)
  const [pan, setPan] = useState<Pos>({ x: 8, y: 8 })
  const nodeRefs = useRef<Record<string, HTMLDivElement | null>>({})
  const canvasRef = useRef<HTMLElement | null>(null)
  const autoFitDone = useRef(false)
  const putInFlight = useRef(false)
  const putPending = useRef<any>(null)
  const flushPut = () => {
    if (putInFlight.current || !putPending.current) return
    const rec = putPending.current
    putPending.current = null
    putInFlight.current = true
    fetch(`/api/projects/${projectId}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ record: rec }),
    })
      .catch(() => {})
      .finally(() => {
        putInFlight.current = false
        flushPut()
      })
  }
  const dragRef = useRef<{ id: string; startX: number; startY: number; orig: Pos } | null>(null)
  const panRef = useRef<{ startX: number; startY: number; orig: Pos } | null>(null)
  const positionsRef = useRef<Record<string, Pos>>({})
  positionsRef.current = positions
  const scaleRef = useRef(scale)
  scaleRef.current = scale
  const panRefState = useRef(pan)
  panRefState.current = pan

  useEffect(() => {
    let cancelled = false

    const populate = (found: any) => {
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
            image: c.image || c.image_url || c.photo || c.avatar || "",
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
    }

    const loadLocal = () => {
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
        populate(found)
      } catch {
        setNotFound(true)
        setLoaded(true)
      }
    }

    // Fuente principal: Supabase. Si la base no responde o el proyecto aun
    // no migro, se cae a la copia de este navegador.
    ;(async () => {
      try {
        const res = await fetch(`/api/projects/${projectId}`, { cache: "no-store" })
        const data = await res.json().catch(() => null)
        if (!cancelled && res.ok && data?.ok && data.record) {
          try {
            const stored = localStorage.getItem("video_ia_projects")
            const arr = stored ? JSON.parse(stored) : []
            if (Array.isArray(arr)) {
              const ix = arr.findIndex((p: any) => String(p.id) === String(projectId))
              if (ix >= 0) arr[ix] = data.record
              else arr.unshift(data.record)
              localStorage.setItem("video_ia_projects", JSON.stringify(arr))
            }
          } catch {}
          populate(data.record)
          return
        }
      } catch {}
      if (!cancelled) loadLocal()
    })()

    return () => {
      cancelled = true
    }
  }, [projectId])

  useEffect(() => {
    const box = chatBoxRef.current
    if (box) box.scrollTop = box.scrollHeight
  }, [chatMessages, chatBusy])

  // Produccion: al abrir el proyecto, el ultimo trabajo de cada clip dice
  // si ya hay video y en que estado va (la cola render_jobs es el registro).
  useEffect(() => {
    if (!loaded || !projectId) return
    let cancelled = false
    ;(async () => {
      try {
        const res = await fetch(`/api/generate?project=${projectId}`)
        const data = await res.json().catch(() => ({}))
        if (cancelled || !data?.ok || !Array.isArray(data.jobs)) return
        const byScene = new Map<string, any>()
        for (const j of data.jobs) byScene.set(String(j.scene_client_id), j)
        if (!byScene.size) return
        setScenes((prev) =>
          prev.map((s) => {
            const j = byScene.get(String(s.id))
            if (!j) return s
            return {
              ...s,
              job_status: j.status,
              video_url: j.status === "done" ? j.result?.video_url || s.video_url : s.video_url,
            }
          }),
        )
      } catch {
        // Sin respuesta: el panel queda como esta.
      }
    })()
    return () => {
      cancelled = true
    }
  }, [loaded, projectId])

  // Zoom con rueda del raton, centrado en el cursor (como ComfyUI)
  useEffect(() => {
    const el = canvasRef.current
    if (!el) return
    const onWheel = (e: WheelEvent) => {
      e.preventDefault()
      const rect = el.getBoundingClientRect()
      const mx = e.clientX - rect.left
      const my = e.clientY - rect.top
      const s = scaleRef.current
      const p = panRefState.current
      const factor = e.deltaY < 0 ? 1.1 : 1 / 1.1
      const ns = Math.min(1.8, Math.max(0.15, s * factor))
      const wx = (mx - p.x) / s
      const wy = (my - p.y) / s
      setScale(ns)
      setPan({ x: mx - wx * ns, y: my - wy * ns })
    }
    el.addEventListener("wheel", onWheel, { passive: false })
    return () => el.removeEventListener("wheel", onWheel)
  }, [loaded, viewTab])

  const selected =
    selection.kind === "clip" ? scenes.find((s) => s.id === selection.id) || null : null
  const selectedCharacter =
    selection.kind === "character" ? characters.find((c) => c.id === selection.id) || null : null
  const selectedCamera = selected?.camera || emptyCamera
  const totalSec = scenes.reduce((sum, s) => sum + (Number(s.durationSec) || 0), 0)
  const approvedCount = scenes.filter((s) => s.approved).length

  const posOf = (id: string): Pos => positions[id] || defaultPos(id, scenes, characters)

  const updateScene = (id: string, patch: Partial<Scene>) => {
    setScenes((prev) =>
      prev.map((s) => (s.id === id ? { ...s, ...patch, production_script: undefined } : s)),
    )
  }

  const writeRecord = (patch: Record<string, unknown>) => {
    let merged: any = null
    try {
      const stored = localStorage.getItem("video_ia_projects")
      const projects = stored ? JSON.parse(stored) : []
      if (Array.isArray(projects)) {
        const idx = projects.findIndex((p: any) => String(p.id) === String(projectId))
        if (idx >= 0) {
          projects[idx] = { ...projects[idx], ...patch }
          merged = projects[idx]
          localStorage.setItem("video_ia_projects", JSON.stringify(projects))
        }
      }
    } catch (e) {
      console.warn("No se pudo guardar localmente", e)
    }
    // La base es la fuente: cada guardado sube el registro completo, EN SERIE
    // (un solo PUT en vuelo; si llegan mas cambios, viaja el ultimo registro).
    // Dos PUT cruzados duplicaban los hijos en la base.
    if (merged) {
      putPending.current = merged
      flushPut()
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

  // Referencias: sube la foto a Supabase Storage (ruta del servidor) y la
  // URL queda en characters.image del registro, que ya viaja a la base.
  const uploadReference = async (characterId: string, file: File) => {
    setRefUploading(true)
    setRefError("")
    try {
      const form = new FormData()
      form.append("file", file)
      form.append("characterId", characterId)
      const res = await fetch(`/api/projects/${projectId}/reference`, { method: "POST", body: form })
      const data = await res.json().catch(() => ({}))
      if (!res.ok || !data.ok) throw new Error(data.detail || "No se pudo subir la foto")
      const next = characters.map((c) =>
        String(c.id) === characterId ? { ...c, image: data.url } : c,
      )
      setCharacters(next)
      writeRecord({ characters: next })
    } catch (e: any) {
      setRefError(e?.message || "Error al subir la foto")
    } finally {
      setRefUploading(false)
    }
  }

  // Compuerta (Fase 4): el servidor decide contra la base. Aqui solo se
  // pide; si el clip no esta aprobado y guardado, la ruta lo rechaza.
  // Si pasa, el trabajo se despacha al motor (Fase 5) y se vigila aqui.
  const watchJob = (jobId: string, scene: Scene) => {
    let tries = 0
    const tick = async () => {
      tries++
      try {
        const res = await fetch(`/api/generate/status?job=${jobId}`)
        const data = await res.json().catch(() => ({}))
        const job = data?.job
        if (job?.status === "done" && data.video_url) {
          setScenes((prev) =>
            prev.map((s) =>
              s.id === scene.id ? { ...s, video_url: data.video_url, job_status: "done" } : s,
            ),
          )
          setProduceMsg(`Clip ${scene.number} producido: el video ya esta en su inspector.`)
          return
        }
        if (job?.status === "error") {
          setScenes((prev) =>
            prev.map((s) => (s.id === scene.id ? { ...s, job_status: "error" } : s)),
          )
          setProduceMsg(`Clip ${scene.number}: el motor marco error: ${job.result?.error || "sin detalle"}`)
          return
        }
      } catch {
        // Un fallo de red no mata la vigilancia; se reintenta.
      }
      if (tries < 60) setTimeout(tick, 12000)
      else setProduceMsg(`Clip ${scene.number}: el motor sigue trabajando; recarga el panel para ver el resultado.`)
    }
    setTimeout(tick, 6000)
  }

  const produceScene = async (scene: Scene): Promise<string | null> => {
    try {
      const res = await fetch("/api/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ projectId, sceneId: scene.id }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok || !data.ok || !data.job?.id) {
        return `Clip ${scene.number}: ${data.detail || `HTTP ${res.status}`}`
      }
      const jobId = String(data.job.id)
      setScenes((prev) =>
        prev.map((s) => (s.id === scene.id ? { ...s, job_status: "queued" } : s)),
      )
      const dRes = await fetch("/api/generate/dispatch", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ jobId }),
      })
      const dData = await dRes.json().catch(() => ({}))
      if (!dRes.ok || !dData.ok) {
        return `Clip ${scene.number}: la compuerta lo acepto pero el despacho fallo: ${dData.detail || `HTTP ${dRes.status}`}`
      }
      if (dData.motor === "sin_configurar") {
        return `Clip ${scene.number}: en la cola, pero el motor aun no esta conectado (falta MOTOR_BASE_URL en el servidor)`
      }
      setScenes((prev) =>
        prev.map((s) => (s.id === scene.id ? { ...s, job_status: "running" } : s)),
      )
      watchJob(jobId, scene)
      return null
    } catch {
      return `Clip ${scene.number}: sin respuesta del servidor`
    }
  }

  const handleProduceOne = async (scene: Scene) => {
    setProducing(true)
    setProduceMsg(`Enviando el clip ${scene.number} a la compuerta...`)
    const err = await produceScene(scene)
    setProducing(false)
    setProduceMsg(
      err
        ? err
        : `Clip ${scene.number} aceptado y despachado al motor: generando (esto tarda minutos). El video aparecera en su inspector.`,
    )
  }

  const handleProduceAll = async () => {
    const approved = scenes.filter((s) => s.approved)
    if (!approved.length) {
      setProduceMsg("Ningun clip aprobado todavia: aprueba al menos un plan (y guarda) para producir.")
      return
    }
    setProducing(true)
    setProduceMsg(`Enviando ${approved.length} clip(s) aprobados a la compuerta...`)
    let ok = 0
    const errors: string[] = []
    for (const s of approved) {
      const err = await produceScene(s)
      if (err) errors.push(err)
      else ok++
    }
    setProducing(false)
    setProduceMsg(
      (ok ? `${ok} clip(s) despachados al motor: generando. Los videos iran apareciendo en cada inspector.` : "La compuerta no acepto ningun clip.") +
        (errors.length ? ` Con problema: ${errors.join(" · ")}` : ""),
    )
  }

  const applyDirectorActions = (actions: any[]): { patch: Record<string, unknown>; resumen: string } => {
    let nextScenes = scenes
    let nextCharacters = characters
    let nextBible = continuityBible
    const applied: string[] = []
    const idxByNumber = (n: unknown) => nextScenes.findIndex((s) => s.number === Number(n))
    for (const a of actions) {
      if (!a || typeof a !== "object") continue
      if (a.type === "aprobar_clip" || a.type === "quitar_aprobacion") {
        const i = idxByNumber(a.numero)
        if (i >= 0) {
          nextScenes = nextScenes.map((s, j) =>
            j === i ? { ...s, approved: a.type === "aprobar_clip", production_script: undefined } : s,
          )
          if (a.resumen) applied.push(a.resumen)
        }
      } else if (a.type === "editar_clip") {
        const i = idxByNumber(a.numero)
        if (i >= 0) {
          const c = a.cambios || {}
          const { shot_type, movement, ...rest } = c
          nextScenes = nextScenes.map((s, j) =>
            j === i
              ? {
                  ...s,
                  ...rest,
                  camera: {
                    ...(s.camera || {}),
                    ...(shot_type !== undefined ? { shot_type } : {}),
                    ...(movement !== undefined ? { movement } : {}),
                  },
                  production_script: undefined,
                }
              : s,
          )
          if (a.resumen) applied.push(a.resumen)
        }
      } else if (a.type === "crear_personaje") {
        const p = a.personaje || {}
        if (p.name) {
          nextCharacters = [
            ...nextCharacters,
            {
              id: `c${Date.now()}${applied.length}`,
              name: p.name,
              role: p.role || "",
              prompt: p.appearance || "",
              appearance: p.appearance,
              wardrobe: p.wardrobe,
            },
          ]
          if (a.resumen) applied.push(a.resumen)
        }
      } else if (a.type === "editar_personaje") {
        const i = nextCharacters.findIndex(
          (c) => c.name.trim().toLowerCase() === String(a.nombre || "").trim().toLowerCase(),
        )
        if (i >= 0) {
          nextCharacters = nextCharacters.map((c, j) => (j === i ? { ...c, ...(a.cambios || {}) } : c))
          if (a.resumen) applied.push(a.resumen)
        }
      } else if (a.type === "agregar_clip") {
        const cl = a.clip || {}
        if (cl.title) {
          nextScenes = [
            ...nextScenes,
            {
              id: `s${Date.now()}${applied.length}`,
              number: nextScenes.length + 1,
              title: cl.title,
              prompt: "",
              status: "pending" as const,
              approved: false,
              durationSec: cl.durationSec || 6,
              summary: cl.summary,
              dialogues: [],
              characters_present: [],
            },
          ]
          if (a.resumen) applied.push(a.resumen)
        }
      } else if (a.type === "actualizar_biblia") {
        if (typeof a.texto === "string") {
          nextBible = a.texto
          if (a.resumen) applied.push(a.resumen)
        }
      }
    }
    if (!applied.length) return { patch: {}, resumen: "" }
    setScenes(nextScenes)
    setCharacters(nextCharacters)
    setContinuityBible(nextBible)
    const patch: Record<string, unknown> = {
      continuity_bible: nextBible,
      characters: nextCharacters,
      scenes: nextScenes.map((s) => ({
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
    }
    return { patch, resumen: applied.join(". ") }
  }

  const clearChat = () => {
    setChatMessages([])
    writeRecord({ director_chat: [] })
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
              action: s.action,
              prompt: s.prompt,
              approved: Boolean(s.approved),
              duration_sec: s.durationSec,
              camera: s.camera,
              mood: s.mood,
              visual_intention: s.visual_intention,
              verbal_intention: s.verbal_intention,
              wardrobe_continuity: s.wardrobe_continuity,
              continuity_in: s.continuity_in,
              continuity_out: s.continuity_out,
              characters_present: presentNames(s),
            })),
          },
        }),
      })
      const data = await res.json().catch(() => null)
      if (data && data.ok && typeof data.reply === "string") {
        let extraPatch: Record<string, unknown> = {}
        let note = ""
        if (Array.isArray(data.actions) && data.actions.length) {
          const applied = applyDirectorActions(data.actions)
          extraPatch = applied.patch
          note = applied.resumen
        }
        const final: ChatMessage[] = [...withUser, { role: "assistant", content: data.reply }]
        if (note) {
          final.push({ role: "system", content: "Cambios aplicados en el proyecto: " + note + "." })
        }
        setChatMessages(final)
        writeRecord({ ...extraPatch, director_chat: final })
      } else {
        const reply: ChatMessage = {
          role: "system",
          content:
            "El Director no respondió en este momento (" +
            (data?.detail || "sin conexión con ME AI") +
            "). Tu mensaje quedó guardado en el historial del proyecto.",
        }
        const final = [...withUser, reply]
        setChatMessages(final)
        writeRecord({ director_chat: final })
      }
    } catch {
      const final: ChatMessage[] = [
        ...withUser,
        {
          role: "system",
          content:
            "El Director no respondió en este momento (sin conexión con ME AI). Tu mensaje quedó guardado en el historial del proyecto.",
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
    setPositions((prev) => ({ ...prev, [scene.id]: defaultPos(scene.id, nextScenes, characters) }))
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

  const handleClearLayout = () => {
    setPositions({})
    writeRecord({ node_positions: {} })
    setScale(0.8)
    setPan({ x: 8, y: 8 })
  }

  // ---- Lienzo de nodos ----
  const startNodeDrag = (e: React.PointerEvent, id: string) => {
    e.stopPropagation()
    dragRef.current = { id, startX: e.clientX, startY: e.clientY, orig: posOf(id) }
    const move = (ev: PointerEvent) => {
      const d = dragRef.current
      if (!d) return
      const dx = (ev.clientX - d.startX) / scaleRef.current
      const dy = (ev.clientY - d.startY) / scaleRef.current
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

  const allNodeIds = [
    "guion",
    "biblia",
    ...characters.map((c) => `char:${c.id}`),
    ...scenes.map((s) => s.id),
    "motor",
  ]

  const fitView = () => {
    const el = canvasRef.current
    if (!el) return
    let minX = Infinity
    let minY = Infinity
    let maxX = -Infinity
    let maxY = -Infinity
    for (const id of allNodeIds) {
      const p = posOf(id)
      const h = nodeRefs.current[id]?.offsetHeight || 190
      minX = Math.min(minX, p.x)
      minY = Math.min(minY, p.y)
      maxX = Math.max(maxX, p.x + NODE_W)
      maxY = Math.max(maxY, p.y + h)
    }
    if (!isFinite(minX)) return
    const cw = el.clientWidth
    const ch = el.clientHeight
    const bw = Math.max(1, maxX - minX)
    const bh = Math.max(1, maxY - minY)
    const s = Math.min(1.1, Math.max(0.15, Math.min((cw - 48) / bw, (ch - 48) / bh)))
    setScale(s)
    setPan({ x: (cw - bw * s) / 2 - minX * s, y: (ch - bh * s) / 2 - minY * s })
  }

  // Auto-encaje al abrir: si el proyecto no trae posiciones guardadas, el
  // grafo completo se ajusta a la ventana (nada de abrir cortado al 80%).
  useEffect(() => {
    if (!loaded || autoFitDone.current || scenes.length === 0) return
    autoFitDone.current = true
    if (Object.keys(positions).length > 0) return
    const raf = requestAnimationFrame(() => requestAnimationFrame(() => fitView()))
    return () => cancelAnimationFrame(raf)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loaded, scenes.length])

  type Edge = { from: string; to: string; kind: "main" | "ref" }
  const edges: Edge[] = [{ from: "guion", to: "biblia", kind: "main" }]
  for (const c of characters) edges.push({ from: "biblia", to: `char:${c.id}`, kind: "main" })
  for (const c of characters) {
    for (const s of scenes) {
      if (presentNames(s).includes(c.name)) {
        edges.push({ from: `char:${c.id}`, to: s.id, kind: "ref" })
      }
    }
  }
  if (scenes.length > 0) {
    edges.push({ from: "biblia", to: scenes[0].id, kind: "main" })
    for (let i = 0; i < scenes.length - 1; i++) {
      edges.push({ from: scenes[i].id, to: scenes[i + 1].id, kind: "main" })
    }
    edges.push({ from: scenes[scenes.length - 1].id, to: "motor", kind: "main" })
  } else {
    edges.push({ from: "biblia", to: "motor", kind: "main" })
  }

  const wirePath = (from: string, to: string): string => {
    const a = posOf(from)
    const b = posOf(to)
    const ha = nodeRefs.current[from]?.offsetHeight || 170
    const x1 = a.x + NODE_W / 2
    const y1 = a.y + ha
    const x2 = b.x + NODE_W / 2
    const y2 = b.y
    const dy = Math.max(40, Math.abs(y2 - y1) / 2)
    return `M ${x1} ${y1} C ${x1} ${y1 + dy}, ${x2} ${y2 - dy}, ${x2} ${y2}`
  }

  const isSelected = (id: string): boolean => {
    if (id === "guion") return selection.kind === "guion"
    if (id === "biblia") return selection.kind === "biblia"
    if (id.startsWith("char:")) return selection.kind === "character" && selection.id === id.slice(5)
    return selection.kind === "clip" && selection.id === id
  }

  const selectNode = (id: string) => {
    if (id === "guion") setSelection({ kind: "guion" })
    else if (id === "biblia") setSelection({ kind: "biblia" })
    else if (id.startsWith("char:")) setSelection({ kind: "character", id: id.slice(5) })
    else if (id !== "motor") setSelection({ kind: "clip", id })
  }

  const nodeShell = (
    id: string,
    zone: React.ReactNode,
    caption: React.ReactNode,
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
        className={`absolute rounded-xl bg-gradient-to-b from-[#1e2027] to-[#121317] border shadow-[0_18px_44px_rgba(0,0,0,0.55)] ring-1 ring-white/[0.05] overflow-visible ${
          sel ? "border-sky-400/80 ring-2 ring-sky-400/40" : "border-white/10"
        }`}
        style={{ left: p.x, top: p.y, width: NODE_W }}
        onPointerDown={() => selectNode(id)}
      >
        {!opts?.noInput && (
          <span className="absolute left-1/2 -translate-x-1/2 -top-[6px] h-3 w-3 rounded-full bg-[#0c0d10] border-2 border-slate-400 shadow-[0_0_0_3px_rgba(9,9,12,0.85)] z-10" />
        )}
        {!opts?.noOutput && (
          <span className="absolute left-1/2 -translate-x-1/2 -bottom-[6px] h-3 w-3 rounded-full bg-sky-400 border-2 border-sky-100/80 shadow-[0_0_10px_rgba(56,189,248,0.9)] z-10" />
        )}
        <div
          className="cursor-grab active:cursor-grabbing select-none"
          onPointerDown={(e) => startNodeDrag(e, id)}
        >
          {zone}
        </div>
        <div className="px-3 py-2.5">{caption}</div>
      </div>
    )
  }

  const imgZone = (content: React.ReactNode) => (
    <div className="h-[104px] bg-gradient-to-b from-black/30 to-black/75 rounded-t-[11px] flex items-center justify-center overflow-hidden relative shadow-[inset_0_1px_0_rgba(255,255,255,0.07)]">
      {content}
    </div>
  )

  const inputCls =
    "w-full px-3 py-2 bg-white/[0.04] border border-white/10 rounded-lg text-sm text-white placeholder-slate-500 focus:outline-none focus:border-sky-400/70 focus:ring-2 focus:ring-sky-500/25 transition-shadow"
  const labelCls = "block text-[10px] font-semibold uppercase tracking-[0.14em] text-slate-500 mb-1.5"
  const cardCls = "bg-white/[0.03] border border-white/[0.07] rounded-xl shadow-[0_10px_28px_rgba(0,0,0,0.35)]"

  const pendingScenes = scenes.filter((s) => !s.approved)
  const approvedScenes = scenes.filter((s) => s.approved)

  return (
    <main className="studio-root h-screen overflow-hidden bg-[#09090c] text-slate-100 flex flex-col antialiased">
      <style>{`.studio-root ::-webkit-scrollbar{width:9px;height:9px}.studio-root ::-webkit-scrollbar-thumb{background:rgba(255,255,255,0.13);border-radius:8px;border:2px solid transparent;background-clip:content-box}.studio-root ::-webkit-scrollbar-thumb:hover{background:rgba(255,255,255,0.24);border:2px solid transparent;background-clip:content-box}.studio-root ::-webkit-scrollbar-track{background:transparent}.studio-root ::selection{background:rgba(56,189,248,0.35)}`}</style>
      <header className="border-b border-white/[0.07] bg-[#0a0a0e]/90 backdrop-blur-md sticky top-0 z-40">
        <div className="px-4 py-2.5 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <img src="/logo.svg" alt="Cinema IA Studio" className="h-8 w-8 rounded-lg shadow-lg shadow-sky-950/60 ring-1 ring-white/20 shrink-0" />
            <h1 className="text-[15px] font-semibold tracking-tight text-white leading-tight truncate">
              {projectTitle || "Estudio"}
            </h1>
            <span className="hidden md:inline text-xs text-slate-500">
              {projectGenre} · {scenes.length} clips · {formatDuration(totalSec)} · {approvedCount} aprobados
            </span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {savedSuccess && (
              <span className="hidden md:flex items-center gap-1 text-xs text-emerald-400 bg-emerald-950/50 border border-emerald-800 px-3 py-1.5 rounded-md">
                <CheckCircle2 className="h-3.5 w-3.5" /> Cambios guardados
              </span>
            )}
            <button
              onClick={handleSave}
              className="flex items-center gap-2 px-4 py-2 bg-gradient-to-b from-sky-500 to-sky-600 hover:from-sky-400 hover:to-sky-500 shadow-lg shadow-sky-950/50 ring-1 ring-inset ring-white/15 text-white text-sm font-medium rounded-full transition-colors"
            >
              <Save className="h-4 w-4" /> Guardar
            </button>
          </div>
        </div>
      </header>

      {!loaded ? (
        <div className="flex-1 flex items-center justify-center text-slate-400 text-sm">Cargando proyecto…</div>
      ) : notFound ? (
        <div className="flex-1 flex flex-col items-center justify-center gap-4 px-4 text-center">
          <Film className="h-12 w-12 text-slate-700" />
          <p className="text-slate-300 font-medium">Este proyecto no está guardado en este navegador.</p>
          <p className="text-slate-500 text-sm max-w-md">
            No aparece en Supabase ni en este navegador. Si es un proyecto anterior a la migración,
            súbelo desde la lista de proyectos.
          </p>
          <button
            onClick={() => router.push("/projects")}
            className="px-5 py-2.5 bg-gradient-to-b from-sky-500 to-sky-600 hover:from-sky-400 hover:to-sky-500 shadow-lg shadow-sky-950/50 ring-1 ring-inset ring-white/15 text-white text-sm font-medium rounded-full transition-colors"
          >
            Volver a Mis Proyectos
          </button>
        </div>
      ) : (
        <div className="flex-1 flex flex-col lg:flex-row min-h-0 overflow-hidden">
          {/* CHAT DEL DIRECTOR */}
          <aside className="lg:w-[320px] shrink-0 flex flex-col border-b lg:border-b-0 lg:border-r border-white/[0.07] bg-[#0e0e12] order-1 min-h-0 max-lg:max-h-[42vh]">
            <div className="px-4 py-3 border-b border-white/[0.07] flex items-center gap-2">
              <span className="text-sm font-semibold text-white truncate">{projectTitle}</span>
              <span className="text-[10px] font-semibold uppercase tracking-[0.12em] px-2 py-0.5 rounded-full bg-sky-500/10 border border-sky-400/25 text-sky-300">
                Director
              </span>
              <div className="flex-1" />
              <button
                onClick={clearChat}
                title="Limpiar el chat"
                aria-label="Limpiar el chat"
                className="p-1.5 rounded-lg text-slate-500 hover:text-red-300 hover:bg-red-950/40 border border-transparent hover:border-red-900/50 transition-colors"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
            <div ref={chatBoxRef} className="flex-1 overflow-y-auto px-3 py-3 space-y-4 min-h-0">
              {chatMessages.length === 0 ? (
                <div className="text-[13px] text-slate-500 leading-relaxed space-y-2">
                  <p>
                    Soy tu Director. Pídeme revisar un clip por su número, ajustar un prompt, cuidar la
                    continuidad entre escenas o preparar el plan de producción.
                  </p>
                  <p>La generación de video llega en la fase del motor; mientras, dejamos cada plan aprobado y listo.</p>
                </div>
              ) : (
                chatMessages.map((m, i) => (
                  <div key={i}>
                    {m.role === "assistant" && (
                      <p className="text-[11px] font-semibold text-sky-400 mb-1">Director</p>
                    )}
                    {m.role === "user" && <p className="text-[11px] font-semibold text-slate-400 mb-1">Tú</p>}
                    <div
                      className={`px-3.5 py-2.5 rounded-xl text-sm leading-relaxed whitespace-pre-wrap ${
                        m.role === "user"
                          ? "bg-gradient-to-b from-sky-500/25 to-sky-600/10 border border-sky-300/20 text-slate-50 shadow-[0_6px_18px_rgba(2,132,199,0.18)]"
                          : m.role === "system"
                            ? "bg-amber-950/60 border border-amber-800/70 text-amber-200 text-xs"
                            : "bg-white/[0.04] border border-white/[0.07] text-slate-200 shadow-[0_4px_14px_rgba(0,0,0,0.25)]"
                      }`}
                    >
                      {m.content}
                    </div>
                  </div>
                ))
              )}
              {chatBusy && (
                <div className="flex items-center gap-2 text-slate-400 text-sm">
                  <Loader2 className="h-4 w-4 animate-spin" /> El Director está pensando…
                </div>
              )}
            </div>
            <div className="p-3 border-t border-white/[0.07] space-y-2 shrink-0 bg-[#0e0e12]">
              <div className="flex gap-2">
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
                  placeholder="Escribe tu mensaje…"
                  className="flex-1 px-3 py-2 bg-[#16171c] border border-white/10 rounded-lg text-sm text-white placeholder-slate-500 focus:outline-none focus:border-sky-400/70 focus:ring-2 focus:ring-sky-500/25 resize-none transition-shadow"
                />
                <button
                  onClick={() => void sendChat()}
                  disabled={!chatInput.trim() || chatBusy}
                  className="self-end p-2.5 bg-gradient-to-b from-sky-500 to-sky-600 hover:from-sky-400 hover:to-sky-500 shadow-lg shadow-sky-950/50 ring-1 ring-inset ring-white/15 disabled:opacity-50 text-white rounded-lg transition-colors"
                  aria-label="Enviar"
                >
                  <Send className="h-4 w-4" />
                </button>
              </div>
              <div className="flex items-center gap-2">
                <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
                <span className="flex rounded-full overflow-hidden border border-white/10 text-[11px]">
                  <button
                    onClick={() => setGateMode("ask")}
                    className={`px-2.5 py-1 ${gateMode === "ask" ? "bg-sky-500 text-white shadow" : "bg-white/[0.05] text-slate-300"}`}
                  >
                    Preguntar
                  </button>
                  <button
                    onClick={() => setGateMode("auto")}
                    className={`px-2.5 py-1 ${gateMode === "auto" ? "bg-sky-500 text-white shadow" : "bg-white/[0.05] text-slate-300"}`}
                  >
                    Auto
                  </button>
                </span>
                <span className="text-[11px] text-slate-500">Compuerta de autorización</span>
              </div>
            </div>
          </aside>

          {/* ESTUDIO */}
          <section className="flex-1 flex flex-col order-2 min-h-0 min-w-0 bg-[#09090c]">
            <div className="px-3 pt-2.5 flex flex-wrap items-center gap-2 shrink-0">
              <button
                onClick={() => router.push("/projects")}
                className="flex items-center gap-2 px-4 py-2 bg-[#16171c] border border-white/10 hover:border-slate-500 rounded-full text-sm font-semibold text-white transition-colors"
              >
                {projectTitle} <ChevronDown className="h-4 w-4 text-slate-400" />
              </button>
              <button
                onClick={() => router.push("/projects/new")}
                className="px-4 py-2 bg-[#16171c] border border-white/10 hover:border-slate-500 rounded-full text-sm text-slate-200 transition-colors"
              >
                + Nuevo
              </button>
              <div className="flex-1" />
              <button
                onClick={handleClearLayout}
                className="px-4 py-2 border border-red-400/70 text-red-300 hover:bg-red-950/40 rounded-full text-sm transition-colors"
              >
                Limpiar todo
              </button>
              <button
                onClick={() => router.push("/projects")}
                className="px-5 py-2 bg-gradient-to-b from-sky-500 to-sky-600 hover:from-sky-400 hover:to-sky-500 shadow-lg shadow-sky-950/50 ring-1 ring-inset ring-white/15 text-white rounded-full text-sm font-medium transition-colors"
              >
                Volver
              </button>
            </div>

            <div className="px-4 pt-3 flex items-center gap-2">
              <button
                onClick={() => setViewTab("canvas")}
                className={`px-4 py-1.5 rounded-full text-sm border transition-colors ${
                  viewTab === "canvas"
                    ? "border-sky-400/60 text-white bg-sky-500/15 shadow-[0_0_0_1px_rgba(56,189,248,0.25),0_6px_16px_rgba(2,132,199,0.25)]"
                    : "border-white/10 text-slate-400 hover:text-white"
                }`}
              >
                Canvas
              </button>
              <button
                onClick={() => setViewTab("tablero")}
                className={`px-4 py-1.5 rounded-full text-sm border transition-colors ${
                  viewTab === "tablero"
                    ? "border-sky-400/60 text-white bg-sky-500/15 shadow-[0_0_0_1px_rgba(56,189,248,0.25),0_6px_16px_rgba(2,132,199,0.25)]"
                    : "border-white/10 text-slate-400 hover:text-white"
                }`}
              >
                Tablero
              </button>
              <div className="flex-1" />
              <p className="hidden lg:block text-[11px] text-slate-500">
                Arrastra los nodos para acomodarlos · Rueda del ratón: zoom · Arrastra el fondo para moverte
              </p>
            </div>

            {viewTab === "tablero" ? (
              <div className="flex-1 overflow-y-auto p-4">
                <div className="grid md:grid-cols-2 gap-4 max-w-[1100px]">
                  <div>
                    <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-400 mb-3">
                      Por aprobar ({pendingScenes.length})
                    </h3>
                    <div className="space-y-2">
                      {pendingScenes.length === 0 && (
                        <p className="text-xs text-slate-600">Nada pendiente: todos los planes están aprobados.</p>
                      )}
                      {pendingScenes.map((s) => (
                        <button
                          key={s.id}
                          onClick={() => {
                            setSelection({ kind: "clip", id: s.id })
                            setViewTab("canvas")
                          }}
                          className="w-full text-left bg-white/[0.03] border border-white/[0.07] hover:border-slate-500 rounded-lg px-3 py-2.5 transition-colors"
                        >
                          <p className="text-sm font-medium text-white">
                            <span className="font-mono text-sky-400 text-xs mr-2">CLIP {s.number}</span>
                            {s.slugline || s.title}
                          </p>
                          {s.summary && <p className="text-xs text-slate-500 mt-0.5 line-clamp-2">{s.summary}</p>}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div>
                    <h3 className="text-xs font-semibold uppercase tracking-wide text-emerald-400 mb-3">
                      Aprobados ({approvedScenes.length})
                    </h3>
                    <div className="space-y-2">
                      {approvedScenes.length === 0 && (
                        <p className="text-xs text-slate-600">Aún no apruebas ningún plan en la compuerta.</p>
                      )}
                      {approvedScenes.map((s) => (
                        <button
                          key={s.id}
                          onClick={() => {
                            setSelection({ kind: "clip", id: s.id })
                            setViewTab("canvas")
                          }}
                          className="w-full text-left bg-white/[0.03] border border-emerald-900/60 hover:border-emerald-600 rounded-lg px-3 py-2.5 transition-colors"
                        >
                          <p className="text-sm font-medium text-white">
                            <span className="font-mono text-emerald-400 text-xs mr-2">CLIP {s.number}</span>
                            {s.slugline || s.title}
                          </p>
                          {s.summary && <p className="text-xs text-slate-500 mt-0.5 line-clamp-2">{s.summary}</p>}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
                <p className="text-[11px] text-slate-600 mt-4">
                  Toca un clip para verlo en el Canvas y editar su plan en el inspector.
                </p>
              </div>
            ) : (
              <div className="flex-1 relative mt-2.5 mx-2.5 mb-2.5 min-h-0 rounded-xl border border-white/[0.07] overflow-hidden bg-[#0c0d10] shadow-[inset_0_1px_0_rgba(255,255,255,0.04),0_24px_60px_rgba(0,0,0,0.4)]">
                <section
                  ref={canvasRef}
                  className="absolute inset-0 overflow-hidden select-none cursor-grab active:cursor-grabbing"
                  onPointerDown={startPan}
                >
                  <div
                    className="absolute origin-top-left"
                    style={{
                      transform: `translate(${pan.x}px, ${pan.y}px) scale(${scale})`,
                      width: 5000,
                      height: 4000,
                      backgroundImage: "radial-gradient(circle, rgba(148,163,184,0.12) 1px, transparent 1px)",
                      backgroundSize: "26px 26px",
                    }}
                  >
                    <svg className="absolute inset-0 pointer-events-none" width={5000} height={4000}>
                      {edges.map((e, i) =>
                        e.kind === "ref" ? (
                          <path key={i} d={wirePath(e.from, e.to)} fill="none" stroke="#8a8f98" strokeWidth={1.4} opacity={0.35} />
                        ) : (
                          <path key={i} d={wirePath(e.from, e.to)} fill="none" stroke="#9aa3ad" strokeWidth={1.8} opacity={0.6} />
                        ),
                      )}
                    </svg>

                    {nodeShell(
                      "guion",
                      imgZone(
                        <>
                          <FileText className="h-8 w-8 text-sky-400/80" />
                          <span className="absolute bottom-1.5 left-2 text-[10px] font-bold tracking-widest text-sky-300">
                            GUION
                          </span>
                        </>,
                      ),
                      <>
                        {logline ? (
                          <p className="text-[11px] text-slate-300 italic line-clamp-2">{logline}</p>
                        ) : (
                          <p className="text-[11px] text-slate-500">Sin logline</p>
                        )}
                        <p className="text-[10px] text-slate-500 mt-1">
                          {scriptText ? `${scriptText.length} caracteres cargados` : "Sin guion cargado"}
                        </p>
                      </>,
                      { noInput: true },
                    )}

                    {nodeShell(
                      "biblia",
                      imgZone(
                        <>
                          <BookOpen className="h-8 w-8 text-purple-400/80" />
                          <span className="absolute bottom-1.5 left-2 text-[10px] font-bold tracking-widest text-purple-300">
                            BIBLIA
                          </span>
                        </>,
                      ),
                      <>
                        <p className="text-[11px] text-slate-300">
                          {characters.length} personajes · {locations.length} locaciones
                        </p>
                        <p className="text-[10px] text-slate-500 mt-1">
                          Continuidad {continuityBible ? "definida" : "sin definir"}
                        </p>
                      </>,
                    )}

                    {characters.map((c) =>
                      nodeShell(
                        `char:${c.id}`,
                        imgZone(
                          c.image ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img src={c.image} alt={c.name} className="h-full w-full object-cover" />
                          ) : (
                            <>
                              <span className="flex flex-col items-center text-slate-500">
                                <User className="h-8 w-8" />
                                <span className="text-[10px] mt-1">Sin referencia</span>
                              </span>
                              <span className="absolute bottom-1.5 left-2 text-[10px] font-bold tracking-widest text-slate-300">
                                REFERENCIA
                              </span>
                            </>
                          ),
                        ),
                        <>
                          <p className="text-xs font-semibold text-slate-100 truncate">{c.name}</p>
                          {c.role && <p className="text-[10px] text-sky-300 truncate">{c.role}</p>}
                        </>,
                      ),
                    )}

                    {scenes.map((s) => {
                      const names = presentNames(s)
                      return (
                        <div key={s.id}>
                          {nodeShell(
                            s.id,
                            imgZone(
                              <>
                                <Clapperboard className="h-8 w-8 text-slate-600" />
                                <span className="absolute top-1.5 left-2 text-[10px] font-bold font-mono text-slate-300">
                                  CLIP {s.number}
                                </span>
                                {s.approved && (
                                  <span className="absolute top-1.5 right-2 text-[9px] px-1.5 py-0.5 rounded bg-emerald-600/30 text-emerald-300 font-bold">
                                    APROBADO
                                  </span>
                                )}
                                <span className="absolute bottom-1.5 left-2 right-2 text-[9px] text-slate-500 font-mono line-clamp-1">
                                  {s.prompt || "Sin prompt"}
                                </span>
                              </>,
                            ),
                            <>
                              <p className="text-[11px] font-medium text-slate-200 line-clamp-2">{s.slugline || s.title}</p>
                              <p className="flex items-center gap-2 text-[10px] text-slate-500 mt-1">
                                <span className="flex items-center gap-1">
                                  <Clock className="h-3 w-3" /> {s.durationSec || 6}s
                                </span>
                                {names.length > 0 && (
                                  <span className="flex items-center gap-1 truncate">
                                    <Users className="h-3 w-3" /> {names.join(", ")}
                                  </span>
                                )}
                              </p>
                            </>,
                          )}
                        </div>
                      )
                    })}

                    {nodeShell(
                      "motor",
                      imgZone(
                        <>
                          <Lock className="h-8 w-8 text-amber-400/80" />
                          <span className="absolute bottom-1.5 left-2 text-[10px] font-bold tracking-widest text-amber-300">
                            MOTOR
                          </span>
                        </>,
                      ),
                      <p className="text-[11px] text-slate-400">
                        Generación en su fase: solo clips aprobados. Sin generación simulada.
                      </p>,
                      { noOutput: true },
                    )}

                    {scenes.length === 0 && (
                      <div
                        className="absolute text-[12px] text-slate-500 max-w-[320px] leading-relaxed"
                        style={{ left: 300, top: 620 }}
                      >
                        Este proyecto no tiene clips: sube el guion desde el nodo GUION o agrega un clip con
                        el botón de abajo. Si en la lista viste este mismo título con clips, abriste su copia
                        vacía (el duplicado).
                      </div>
                    )}
                  </div>
                </section>

                <div className="absolute bottom-3 left-3 z-20 flex gap-2 bg-[#14161b]/90 border border-white/10 rounded-xl shadow-[0_14px_36px_rgba(0,0,0,0.5)] ring-1 ring-white/[0.04] p-2 backdrop-blur">
                  <input
                    value={newSceneTitle}
                    onChange={(e) => setNewSceneTitle(e.target.value)}
                    placeholder="Título del nuevo clip"
                    className="w-48 px-3 py-1.5 bg-white/[0.05] border border-white/10 rounded-md text-sm text-white placeholder-slate-500 focus:outline-none focus:border-sky-600"
                  />
                  <button
                    onClick={handleAddScene}
                    disabled={!newSceneTitle.trim()}
                    className="flex items-center gap-1 px-3 py-1.5 bg-white/[0.05] hover:bg-[#26272c] disabled:opacity-50 text-white text-sm rounded-md border border-[#3a3b41] transition-colors"
                  >
                    <Plus className="h-4 w-4" /> Nodo clip
                  </button>
                </div>

                <div className="absolute bottom-3 left-1/2 -translate-x-1/2 z-20 hidden md:flex items-center gap-2">
                  <button
                    onClick={() => router.push(`/projects/${projectId}/script`)}
                    className="px-4 py-2 bg-[#16171c]/90 border border-white/10 hover:border-slate-500 rounded-full text-sm text-slate-200 backdrop-blur transition-colors"
                  >
                    Preparar todo el guion
                  </button>
                  <button
                    onClick={handleProduceAll}
                    disabled={producing}
                    title="Envia los clips aprobados a la cola del motor; el servidor verifica cada aprobacion contra la base"
                    className="flex items-center gap-1.5 px-4 py-2 bg-[#16171c]/90 border border-white/10 hover:border-sky-600 disabled:opacity-50 rounded-full text-sm text-slate-200 backdrop-blur transition-colors"
                  >
                    <Clapperboard className="h-3.5 w-3.5" /> {producing ? "Produciendo..." : "Producir el alcance"}
                  </button>
                  <button
                    disabled
                    title="Se activa en la fase del motor"
                    className="flex items-center gap-1.5 px-4 py-2 bg-[#16171c]/70 border border-white/[0.07] rounded-full text-sm text-slate-500 cursor-not-allowed"
                  >
                    <Lock className="h-3.5 w-3.5" /> Montar lo producido
                  </button>
                </div>

                {produceMsg && (
                  <div className="absolute bottom-16 left-1/2 -translate-x-1/2 z-20 max-w-xl px-4 py-2 bg-[#14161b]/95 border border-sky-800/60 rounded-xl text-xs text-sky-200 shadow-[0_14px_36px_rgba(0,0,0,0.5)] backdrop-blur">
                    {produceMsg}
                  </div>
                )}

                <div className="absolute bottom-3 right-3 z-20 flex items-center gap-1 bg-[#14161b]/90 border border-white/10 rounded-xl shadow-[0_14px_36px_rgba(0,0,0,0.5)] ring-1 ring-white/[0.04] p-1 backdrop-blur">
                  <button
                    onClick={() => setScale((s) => Math.max(0.15, +(s - 0.1).toFixed(2)))}
                    className="px-2.5 py-1.5 text-slate-300 hover:text-white hover:bg-[#26272c] rounded"
                    aria-label="Alejar"
                  >
                    <Minus className="h-4 w-4" />
                  </button>
                  <button
                    onClick={() => setScale((s) => Math.min(1.8, +(s + 0.1).toFixed(2)))}
                    className="px-2.5 py-1.5 text-slate-300 hover:text-white hover:bg-[#26272c] rounded"
                    aria-label="Acercar"
                  >
                    <Plus className="h-4 w-4" />
                  </button>
                  <button
                    onClick={fitView}
                    className="px-3 py-1.5 text-sm text-slate-200 hover:bg-[#26272c] rounded"
                  >
                    Encajar
                  </button>
                  <span className="px-2 text-[11px] text-slate-400">{Math.round(scale * 100)}%</span>
                </div>
              </div>
            )}
          </section>

          {/* INSPECTOR DEL NODO */}
          <aside className="lg:w-[340px] shrink-0 lg:overflow-y-auto min-h-0 border-t lg:border-t-0 lg:border-l border-white/[0.07] p-3 bg-[#0e0e12] order-3">
            {selection.kind === "guion" ? (
              <div className="space-y-4">
                <h3 className="flex items-center gap-2 text-sm font-semibold text-white">
                  <FileText className="h-4 w-4 text-sky-400" /> Inspector · Guion
                </h3>
                <div className={`${cardCls} p-4 space-y-3`}>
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
                      <pre className="text-[11px] leading-relaxed text-slate-400 whitespace-pre-wrap font-mono bg-black/40 border border-white/[0.07] rounded-lg p-3 max-h-80 overflow-y-auto">
                        {scriptText.slice(0, 3000)}
                      </pre>
                    ) : (
                      <p className="text-xs text-slate-500">Este proyecto no trae guion cargado.</p>
                    )}
                  </div>
                  <button
                    onClick={() => router.push(`/projects/${projectId}/script`)}
                    className="w-full flex items-center justify-center gap-2 px-4 py-2.5 bg-gradient-to-b from-sky-500 to-sky-600 hover:from-sky-400 hover:to-sky-500 shadow-lg shadow-sky-950/50 ring-1 ring-inset ring-white/15 text-white text-sm font-medium rounded-full transition-colors"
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
                <div className={`${cardCls} p-4 space-y-4`}>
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
                          <li key={c.id} className="border-b border-white/[0.07] pb-3 last:border-0 last:pb-0">
                            <p className="text-sm font-medium text-white">{c.name}</p>
                            {c.role && <p className="text-xs text-sky-300">{c.role}</p>}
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
                          <li key={`${l.name}-${i}`} className="border-b border-white/[0.07] pb-3 last:border-0 last:pb-0">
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
                    className="w-full flex items-center justify-center gap-2 px-4 py-2.5 bg-gradient-to-b from-sky-500 to-sky-600 hover:from-sky-400 hover:to-sky-500 shadow-lg shadow-sky-950/50 ring-1 ring-inset ring-white/15 text-white text-sm font-medium rounded-full transition-colors"
                  >
                    <Save className="h-4 w-4" /> Guardar biblia
                  </button>
                </div>
              </div>
            ) : selection.kind === "character" ? (
              <div className="space-y-4">
                <h3 className="flex items-center gap-2 text-sm font-semibold text-white">
                  <User className="h-4 w-4 text-slate-300" /> Inspector · Referencia
                </h3>
                {!selectedCharacter ? (
                  <div className={`${cardCls} p-6 text-center text-sm text-slate-400`}>
                    Este personaje ya no está en la biblia.
                  </div>
                ) : (
                  <div className={`${cardCls} p-4 space-y-3`}>
                    {selectedCharacter.image ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={selectedCharacter.image}
                        alt={selectedCharacter.name}
                        className="w-full h-44 object-cover rounded-lg"
                      />
                    ) : (
                      <div className="w-full h-44 rounded-lg bg-black/60 flex flex-col items-center justify-center text-slate-500 gap-2">
                        <ImageIcon className="h-8 w-8" />
                        <p className="text-xs">Sin foto de referencia en la biblia</p>
                      </div>
                    )}
                    <label
                      className={`flex items-center justify-center gap-2 px-3 py-2 rounded-md text-sm border transition-colors ${
                        refUploading
                          ? "bg-white/[0.03] text-slate-500 border-white/10 cursor-wait"
                          : "bg-white/[0.05] hover:bg-[#26272c] text-white border-[#3a3b41] cursor-pointer"
                      }`}
                    >
                      <Upload className="h-4 w-4" />
                      {refUploading
                        ? "Subiendo foto..."
                        : selectedCharacter.image
                          ? "Cambiar foto de referencia"
                          : "Subir foto de referencia"}
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        disabled={refUploading}
                        onChange={(e) => {
                          const f = e.target.files?.[0]
                          if (f) uploadReference(String(selectedCharacter.id), f)
                          e.target.value = ""
                        }}
                      />
                    </label>
                    {refError && <p className="text-xs text-red-400">{refError}</p>}
                    <p className="text-base font-semibold text-white">{selectedCharacter.name}</p>
                    {selectedCharacter.role && <p className="text-sm text-sky-300">{selectedCharacter.role}</p>}
                    {selectedCharacter.appearance && (
                      <div>
                        <label className={labelCls}>Apariencia</label>
                        <p className="text-sm text-slate-300">{selectedCharacter.appearance}</p>
                      </div>
                    )}
                    {selectedCharacter.wardrobe && (
                      <div>
                        <label className={labelCls}>Vestuario</label>
                        <p className="text-sm text-slate-300">{selectedCharacter.wardrobe}</p>
                      </div>
                    )}
                    {selectedCharacter.voice_type && (
                      <div>
                        <label className={labelCls}>Voz</label>
                        <p className="text-sm text-slate-300">{selectedCharacter.voice_type}</p>
                      </div>
                    )}
                    {selectedCharacter.prompt && (
                      <div>
                        <label className={labelCls}>Prompt de referencia</label>
                        <p className="text-xs text-slate-400 font-mono">{selectedCharacter.prompt}</p>
                      </div>
                    )}
                    <p className="text-[11px] text-slate-600">
                      Esta referencia alimenta por cable a los clips donde el personaje aparece.
                    </p>
                  </div>
                )}
              </div>
            ) : (
              <>
                <h3 className="flex items-center gap-2 text-sm font-semibold text-white mb-3">
                  <Camera className="h-4 w-4 text-sky-400" /> Inspector del clip
                </h3>
                {!selected ? (
                  <div className={`${cardCls} p-6 text-center text-sm text-slate-400`}>
                    Selecciona un nodo del lienzo para ver y editar su producción.
                  </div>
                ) : (
                  <div className="space-y-4">
                    <div className={`${cardCls} border-t-4 ${selected.approved ? "border-t-emerald-500" : "border-t-amber-500"} p-4`}>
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
                          <button
                            onClick={() => handleProduceOne(selected)}
                            disabled={producing}
                            className="px-3 py-1.5 bg-sky-600 hover:bg-sky-500 disabled:opacity-50 text-white text-xs font-medium rounded-md transition-colors"
                          >
                            {producing ? "Enviando..." : "Producir este clip"}
                          </button>
                        </div>
                      ) : (
                        <button
                          onClick={() => updateScene(selected.id, { approved: true })}
                          className="px-4 py-2 bg-gradient-to-b from-emerald-500 to-emerald-600 hover:from-emerald-400 hover:to-emerald-500 shadow-lg shadow-emerald-950/50 ring-1 ring-inset ring-white/15 text-white text-sm font-medium rounded-full transition-colors"
                        >
                          Aprobar plan de este clip
                        </button>
                      )}
                    </div>

                    <div className={`${cardCls} p-4 space-y-3`}>
                      <p className="flex items-center gap-2 text-sm font-semibold text-white">
                        <Clapperboard className="h-4 w-4 text-sky-400" /> Producción
                      </p>
                      {selected.video_url ? (
                        <>
                          {/* eslint-disable-next-line jsx-a11y/media-has-caption */}
                          <video
                            src={selected.video_url}
                            controls
                            className="w-full rounded-lg bg-black"
                          />
                          <a
                            href={selected.video_url}
                            target="_blank"
                            rel="noreferrer"
                            className="text-xs text-sky-300 hover:text-sky-200 underline"
                          >
                            Abrir el video en grande
                          </a>
                        </>
                      ) : selected.job_status === "running" ? (
                        <p className="text-xs text-amber-300">
                          El motor está generando este clip... puede tardar varios minutos. Esta
                          vista se actualiza sola.
                        </p>
                      ) : selected.job_status === "queued" ? (
                        <p className="text-xs text-slate-400">
                          En la cola del motor: aún no se despacha (el motor no está conectado o
                          sigue ocupado).
                        </p>
                      ) : selected.job_status === "error" ? (
                        <p className="text-xs text-red-400">
                          El último intento marcó error en el motor. Revisa el mensaje de producción
                          y vuelve a producir.
                        </p>
                      ) : (
                        <p className="text-xs text-slate-400">
                          Sin producir todavía. Con el plan aprobado y guardado, «Producir este
                          clip» lo manda al motor MiniMax-H3.
                        </p>
                      )}
                    </div>

                    <div className={`${cardCls} p-4 space-y-4`}>
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-white truncate">
                            Clip #{selected.number} — {selected.title}
                          </p>
                          {selected.slugline && <p className="text-xs text-sky-300 truncate">{selected.slugline}</p>}
                        </div>
                        <button
                          onClick={() => handleDeleteScene(selected.id)}
                          className="p-2 text-slate-500 hover:text-red-400 hover:bg-white/[0.05] rounded-lg transition-colors"
                          aria-label="Eliminar clip"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>

                      <div>
                        <label className={labelCls}>Guion de producción</label>
                        <pre className="text-[11px] leading-relaxed text-slate-300 whitespace-pre-wrap font-mono bg-black/40 border border-white/[0.07] rounded-lg p-3 max-h-72 overflow-y-auto">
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
                        className="w-full flex items-center justify-center gap-2 px-4 py-2.5 bg-gradient-to-b from-sky-500 to-sky-600 hover:from-sky-400 hover:to-sky-500 shadow-lg shadow-sky-950/50 ring-1 ring-inset ring-white/15 text-white text-sm font-medium rounded-full transition-colors"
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
