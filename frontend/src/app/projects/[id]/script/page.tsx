"use client"

import { useState, useRef, useEffect } from "react"
import { useParams, useRouter } from "next/navigation"
import { ArrowLeft, Film, FileText, Save, Upload, Loader2, Users, Clock, CheckCircle2, Sparkles } from "lucide-react"
import { extractDocxTextFromFile } from "@/lib/docx"
import {
  formatClipProductionScript,
  type ScriptAnalysisResult,
  type ScriptClip,
} from "@/lib/script-analysis"

interface Character {
  id: string
  name: string
  role: string
  visual_prompt: string
}

interface Scene {
  id: string
  scene_number: number
  title: string
  description: string
  visual_prompt: string
  dialogue: string
  characters_involved: string[]
  duration_seconds: number
  mood: string
}

interface ScriptAnalysis {
  project_id: string
  title: string
  total_scenes: number
  estimated_duration_seconds: number
  characters: Character[]
  scenes: Scene[]
}

function toLocalScenes(clips: ScriptClip[]) {
  return clips.map((clip) => ({
    id: `s${clip.number}`,
    number: clip.number,
    title: clip.title,
    prompt: clip.prompt,
    status: "pending" as const,
    approved: false,
    durationSec: Number(clip.duration_sec) || 6,
    slugline: clip.slugline,
    location: clip.location,
    time_of_day: clip.time_of_day,
    summary: clip.summary,
    action: clip.action,
    characters_present: clip.characters_present || [],
    dialogues: clip.dialogues || [],
    camera: clip.camera,
    visual_intention: clip.visual_intention,
    verbal_intention: clip.verbal_intention,
    wardrobe_continuity: clip.wardrobe_continuity,
    continuity_in: clip.continuity_in,
    continuity_out: clip.continuity_out,
    mood: clip.mood,
    production_script: formatClipProductionScript(clip),
  }))
}

export default function ScriptPage() {
  const params = useParams()
  const router = useRouter()
  const projectId = params?.id as string

  const [content, setContent] = useState("")
  const [saved, setSaved] = useState(false)
  const [file, setFile] = useState<File | null>(null)
  const [analyzing, setAnalyzing] = useState(false)
  const [analysis, setAnalysis] = useState<ScriptAnalysis | null>(null)
  const [error, setError] = useState("")
  const [projectTitle, setProjectTitle] = useState("")
  const [appliedMsg, setAppliedMsg] = useState("")
  const fileInputRef = useRef<HTMLInputElement>(null)

  const readRecord = async (): Promise<any | null> => {
    try {
      const res = await fetch(`/api/projects/${projectId}`, { cache: "no-store" })
      const data = await res.json().catch(() => null)
      if (res.ok && data?.ok && data.record) return data.record
    } catch {}
    try {
      const stored = localStorage.getItem("video_ia_projects")
      const arr = stored ? JSON.parse(stored) : []
      return Array.isArray(arr)
        ? arr.find((p: any) => String(p.id) === String(projectId)) || null
        : null
    } catch {
      return null
    }
  }

  const persistRecord = async (record: any) => {
    try {
      const stored = localStorage.getItem("video_ia_projects")
      const arr = stored ? JSON.parse(stored) : []
      if (Array.isArray(arr)) {
        const ix = arr.findIndex((p: any) => String(p.id) === String(projectId))
        if (ix >= 0) arr[ix] = record
        else arr.unshift(record)
        localStorage.setItem("video_ia_projects", JSON.stringify(arr))
      }
    } catch {}
    try {
      await fetch(`/api/projects/${projectId}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ record }),
      })
    } catch {}
  }

  useEffect(() => {
    ;(async () => {
      const rec = await readRecord()
      if (rec) {
        setProjectTitle(rec.title || "")
        if (typeof rec.script === "string" && rec.script) setContent(rec.script)
      }
    })()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projectId])

  const handleSave = async () => {
    const rec =
      (await readRecord()) || {
        id: projectId,
        title: projectTitle || "Proyecto sin título",
        scenes: [],
        characters: [],
        locations: [],
      }
    await persistRecord({ ...rec, script: content })
    setSaved(true)
    setTimeout(() => setSaved(false), 2500)
  }

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const selected = e.target.files?.[0]
    if (selected && selected.name.endsWith('.docx')) {
      setFile(selected)
      setError("")
    } else if (selected) {
      setError("Solo se aceptan archivos .docx")
      setFile(null)
    }
  }

  const handleAnalyze = async () => {
    if (!file) return

    setAnalyzing(true)
    setError("")
    setAnalysis(null)
    setAppliedMsg("")

    try {
      // El Word se lee en el navegador y el desglose corre en la ruta del
      // propio estudio (/api/script/analyze, con ME AI y respaldo heuristico).
      const scriptText = await extractDocxTextFromFile(file)
      if (!scriptText.trim()) {
        throw new Error("El Word no trajo texto legible.")
      }

      const response = await fetch("/api/script/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          script_text: scriptText,
          filename: file.name,
          title: projectTitle || file.name.replace(/\.docx$/i, ""),
        }),
      })
      const data = await response.json().catch(() => null)
      if (!response.ok || !data?.analysis) {
        throw new Error(data?.detail || "Error al analizar el guion")
      }
      const a: ScriptAnalysisResult = data.analysis

      const display: ScriptAnalysis = {
        project_id: projectId,
        title: a.title || projectTitle || file.name,
        total_scenes: (a.clips || []).length,
        estimated_duration_seconds: a.estimated_duration_seconds || (a.clips || []).reduce(
          (t, c) => t + (Number(c.duration_sec) || 6),
          0,
        ),
        characters: (a.characters || []).map((c, i) => ({
          id: `c${i + 1}`,
          name: c.name,
          role: c.role || "",
          visual_prompt: c.prompt || c.appearance || "",
        })),
        scenes: (a.clips || []).map((c) => ({
          id: `s${c.number}`,
          scene_number: c.number,
          title: c.title,
          description: c.summary || "",
          visual_prompt: c.prompt || "",
          dialogue: (c.dialogues || []).map((d) => `${d.character}: ${d.text}`).join("\n"),
          characters_involved: c.characters_present || [],
          duration_seconds: Number(c.duration_sec) || 6,
          mood: c.mood || "",
        })),
      }
      setAnalysis(display)
      setContent(
        `Guion analizado: ${display.title}\n\nEscenas detectadas: ${display.total_scenes}\nDuración estimada: ${Math.floor(display.estimated_duration_seconds / 60)} minutos\n\nPersonajes:\n${display.characters.map(c => `- ${c.name} (${c.role})`).join('\n')}`,
      )

      // El desglose se APLICA al proyecto: biblia, personajes y clips
      // quedan guardados en Supabase y en la copia local.
      const rec =
        (await readRecord()) || {
          id: projectId,
          title: display.title,
          genre: a.genre || "",
          status: "draft",
          createdAt: new Date().toISOString(),
          scenes: [],
          characters: [],
          locations: [],
        }
      const updated = {
        ...rec,
        title: a.title || rec.title,
        genre: a.genre || rec.genre || "",
        logline: a.logline || rec.logline || "",
        continuity_bible: a.continuity_bible || rec.continuity_bible || "",
        script: scriptText.slice(0, 80_000),
        locations: a.locations || [],
        characters: (a.characters || []).map((c, idx) => ({
          id: `c${idx + 1}`,
          name: c.name,
          role: [c.role, c.voice_type ? `Voz: ${c.voice_type}` : ""].filter(Boolean).join(" · "),
          prompt: [c.prompt, c.appearance, c.wardrobe, c.continuity_notes].filter(Boolean).join(" | "),
          appearance: c.appearance,
          wardrobe: c.wardrobe,
          voice_type: c.voice_type,
        })),
        scenes: toLocalScenes(a.clips || []),
        from_script: true,
      }
      await persistRecord(updated)
      setAppliedMsg(
        `Desglose aplicado al proyecto: ${updated.scenes.length} clips y ${updated.characters.length} personajes guardados. Ya están en el estudio.`,
      )
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error desconocido")
    } finally {
      setAnalyzing(false)
    }
  }

  const handleUploadClick = () => {
    fileInputRef.current?.click()
  }

  return (
    <main className="min-h-screen bg-gradient-to-br from-slate-950 via-slate-900 to-slate-950">
      <header className="border-b border-slate-800 bg-slate-950/50 backdrop-blur-sm">
        <div className="container mx-auto px-4 py-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <button
                onClick={() => router.push(`/projects/${projectId}`)}
                className="p-2 hover:bg-slate-800 rounded-lg transition-colors"
              >
                <ArrowLeft className="h-5 w-5 text-slate-400" />
              </button>
              <Film className="h-8 w-8 text-cyan-400" />
              <h1 className="text-2xl font-bold text-white">Guion</h1>
              {projectTitle && <span className="text-slate-400 text-sm">{projectTitle}</span>}
            </div>
            <button
              onClick={handleSave}
              className="inline-flex items-center gap-2 px-4 py-2 bg-cyan-600 hover:bg-cyan-700 text-white rounded-lg transition-colors"
            >
              <Save className="h-4 w-4" />
              {saved ? "Guardado" : "Guardar"}
            </button>
          </div>
        </div>
      </header>

      <section className="container mx-auto px-4 py-8">
        <div className="max-w-4xl mx-auto space-y-6">
          {/* Carga de archivo Word */}
          <div className="p-6 bg-slate-900/50 border border-slate-800 rounded-xl space-y-4">
            <h2 className="text-lg font-semibold text-white flex items-center gap-2">
              <FileText className="h-5 w-5 text-cyan-400" />
              Analizar guion desde Word
            </h2>

            <div className="flex items-center gap-4">
              <input
                ref={fileInputRef}
                type="file"
                accept=".docx"
                onChange={handleFileChange}
                className="hidden"
              />
              <button
                onClick={handleUploadClick}
                className="inline-flex items-center gap-2 px-4 py-2 bg-slate-800 hover:bg-slate-700 text-white rounded-lg transition-colors"
              >
                <Upload className="h-4 w-4" />
                Seleccionar archivo .docx
              </button>

              {file && (
                <span className="text-sm text-slate-300">
                  {file.name} ({(file.size / 1024).toFixed(1)} KB)
                </span>
              )}

              <button
                onClick={handleAnalyze}
                disabled={!file || analyzing}
                className="inline-flex items-center gap-2 px-4 py-2 bg-cyan-600 hover:bg-cyan-700 disabled:bg-slate-700 disabled:cursor-not-allowed text-white rounded-lg transition-colors"
              >
                {analyzing ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Analizando...
                  </>
                ) : (
                  <>
                    <Sparkles className="h-4 w-4" />
                    Analizar guion
                  </>
                )}
              </button>
            </div>

            {error && (
              <div className="p-3 bg-red-900/20 border border-red-800 rounded-lg text-red-400 text-sm">
                {error}
              </div>
            )}

            {appliedMsg && (
              <div className="p-3 bg-emerald-900/20 border border-emerald-800 rounded-lg text-emerald-300 text-sm flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                {appliedMsg}
                <button
                  onClick={() => router.push(`/projects/${projectId}`)}
                  className="ml-auto px-3 py-1 bg-emerald-600 hover:bg-emerald-700 text-white rounded-md text-xs shrink-0"
                >
                  Abrir el estudio
                </button>
              </div>
            )}
          </div>

          {/* Resultados del análisis */}
          {analysis && (
            <div className="space-y-6">
              {/* Información general */}
              <div className="p-6 bg-slate-900/50 border border-slate-800 rounded-xl">
                <h3 className="text-lg font-semibold text-white mb-4">{analysis.title}</h3>
                <div className="grid grid-cols-3 gap-4 text-sm">
                  <div className="flex items-center gap-2 text-slate-300">
                    <Film className="h-4 w-4 text-cyan-400" />
                    {analysis.total_scenes} escenas
                  </div>
                  <div className="flex items-center gap-2 text-slate-300">
                    <Clock className="h-4 w-4 text-cyan-400" />
                    {Math.floor(analysis.estimated_duration_seconds / 60)} minutos
                  </div>
                  <div className="flex items-center gap-2 text-slate-300">
                    <Users className="h-4 w-4 text-cyan-400" />
                    {analysis.characters.length} personajes
                  </div>
                </div>
              </div>

              {/* Personajes detectados */}
              <div className="p-6 bg-slate-900/50 border border-slate-800 rounded-xl">
                <h3 className="text-lg font-semibold text-white mb-4 flex items-center gap-2">
                  <Users className="h-5 w-5 text-cyan-400" />
                  Personajes detectados
                </h3>
                <div className="grid md:grid-cols-2 gap-4">
                  {analysis.characters.map((character) => (
                    <div key={character.id} className="p-4 bg-slate-950 border border-slate-800 rounded-lg">
                      <div className="font-medium text-white">{character.name}</div>
                      <div className="text-sm text-slate-400">{character.role}</div>
                      <div className="text-xs text-slate-500 mt-2 font-mono">
                        {character.visual_prompt}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Escenas detectadas */}
              <div className="p-6 bg-slate-900/50 border border-slate-800 rounded-xl">
                <h3 className="text-lg font-semibold text-white mb-4 flex items-center gap-2">
                  <Film className="h-5 w-5 text-cyan-400" />
                  Escenas detectadas
                </h3>
                <div className="space-y-4">
                  {analysis.scenes.map((scene) => (
                    <div key={scene.id} className="p-4 bg-slate-950 border border-slate-800 rounded-lg">
                      <div className="flex items-start justify-between mb-2">
                        <div>
                          <div className="font-medium text-white">
                            Escena {scene.scene_number}: {scene.title}
                          </div>
                          <div className="text-sm text-slate-400 mt-1">
                            {scene.description}
                          </div>
                        </div>
                        <div className="flex items-center gap-1 text-xs text-slate-500">
                          <Clock className="h-3 w-3" />
                          {scene.duration_seconds}s
                        </div>
                      </div>

                      <div className="text-xs text-slate-500 font-mono mb-2">
                        {scene.visual_prompt}
                      </div>

                      {scene.dialogue && (
                        <div className="text-sm text-slate-300 italic border-l-2 border-cyan-600 pl-3">
                          {scene.dialogue}
                        </div>
                      )}

                      <div className="flex items-center gap-2 mt-3 text-xs text-slate-500">
                        <Users className="h-3 w-3" />
                        {scene.characters_involved.join(", ")}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* Editor de texto */}
          <div className="p-6 bg-slate-900/50 border border-slate-800 rounded-xl">
            <h2 className="text-lg font-semibold text-white mb-4">Editor de guion</h2>
            <textarea
              value={content}
              onChange={(e) => setContent(e.target.value)}
              placeholder="Escribe o pega tu guion aquí..."
              className="w-full h-[50vh] bg-slate-950 border border-slate-800 rounded-lg p-4 text-slate-200 font-mono text-sm leading-relaxed focus:outline-none focus:border-cyan-600 resize-none"
            />
          </div>
        </div>
      </section>
    </main>
  )
}
