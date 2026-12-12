"use client"

import { useState, useEffect } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { Film, Plus, ArrowLeft, Calendar, Clock, Video, Image as ImageIcon, Music, Settings, Trash2, Play, Upload } from "lucide-react"

interface Project {
  id: string
  title: string
  genre: string
  duration: string
  status: "draft" | "production" | "rendering" | "completed"
  createdAt: string
  scenes: number
  characters: number
}

const sampleProjects: Project[] = [
  {
    id: "1",
    title: "El Último Amanecer",
    genre: "Ciencia Ficción",
    duration: "12 min",
    status: "production",
    createdAt: "2024-01-15",
    scenes: 24,
    characters: 5,
  },
  {
    id: "2",
    title: "Sombras del Pasado",
    genre: "Thriller",
    duration: "8 min",
    status: "draft",
    createdAt: "2024-01-20",
    scenes: 12,
    characters: 3,
  },
  {
    id: "3",
    title: "Naturaleza Viva",
    genre: "Documental",
    duration: "25 min",
    status: "completed",
    createdAt: "2024-01-10",
    scenes: 45,
    characters: 0,
  },
]

const statusColors = {
  draft: "bg-slate-600 text-slate-200",
  production: "bg-cyan-600/20 text-cyan-400",
  rendering: "bg-purple-600/20 text-purple-400",
  completed: "bg-emerald-600/20 text-emerald-400",
}

const statusLabels = {
  draft: "Borrador",
  production: "En Producción",
  rendering: "Renderizando",
  completed: "Completado",
}

const durationLabels: Record<string, string> = {
  corto: "Cortometraje",
  medio: "Mediometraje",
  largo: "Largometraje",
}

const validStatuses = ["draft", "production", "rendering", "completed"]

function normalizeStoredProject(p: any): Project {
  const rawStatus = typeof (p && p.status) === "string" ? p.status : "draft"
  const status = (validStatuses.includes(rawStatus) ? rawStatus : "draft") as Project["status"]
  const rawDuration = typeof (p && p.duration) === "string" ? p.duration : ""
  return {
    id: String((p && p.id) != null ? p.id : ""),
    title: typeof (p && p.title) === "string" && p.title ? p.title : "Sin titulo",
    genre: typeof (p && p.genre) === "string" && p.genre ? p.genre : "Sin genero",
    duration: durationLabels[rawDuration] || rawDuration || "0 min",
    status,
    createdAt: String((p && (p.createdAt || p.created_at)) || new Date().toISOString()).split("T")[0],
    scenes: Array.isArray(p && p.scenes) ? p.scenes.length : Number(p && p.scenes) || 0,
    characters: Array.isArray(p && p.characters) ? p.characters.length : Number(p && p.characters) || 0,
  }
}
export default function ProjectsPage() {
  const router = useRouter()
  const [projects, setProjects] = useState<Project[]>(sampleProjects)
  const [showNewProject, setShowNewProject] = useState(false)
  const [newTitle, setNewTitle] = useState("")
  const [newGenre, setNewGenre] = useState("")
  const [cloudMode, setCloudMode] = useState(false)
  const [localPending, setLocalPending] = useState(0)
  const [importing, setImporting] = useState(false)
  const [importMsg, setImportMsg] = useState("")

  const readLocalRecords = (): any[] => {
    try {
      const stored = localStorage.getItem("video_ia_projects")
      const parsed = stored ? JSON.parse(stored) : []
      return Array.isArray(parsed) ? parsed : []
    } catch {
      return []
    }
  }

  const countPending = (cloudIds: Set<string>) => {
    const pending = readLocalRecords().filter((p: any) => p && p.id && !cloudIds.has(String(p.id)))
    setLocalPending(pending.length)
  }

  const loadCloud = async (): Promise<boolean> => {
    try {
      const res = await fetch("/api/projects", { cache: "no-store" })
      const data = await res.json().catch(() => null)
      if (res.ok && data?.ok && Array.isArray(data.projects)) {
        const formatted: Project[] = data.projects.map((p: any) => ({
          id: String(p.id),
          title: p.title || "Sin titulo",
          genre: p.genre || "Sin genero",
          duration: durationLabels[p.duration] || p.duration || "0 min",
          status: (validStatuses.includes(p.status) ? p.status : "draft") as Project["status"],
          createdAt: String(p.createdAt || new Date().toISOString()).split("T")[0],
          scenes: Number(p.scenes) || 0,
          characters: Number(p.characters) || 0,
        }))
        setProjects(formatted)
        setCloudMode(true)
        countPending(new Set(formatted.map((p) => p.id)))
        return true
      }
    } catch {}
    return false
  }

  useEffect(() => {
    async function loadProjects() {
      // Fuente principal: Supabase. La copia de este navegador queda como
      // respaldo y como origen de la migracion.
      if (await loadCloud()) return
      setCloudMode(false)
      countPending(new Set())
      try {
        const stored = localStorage.getItem("video_ia_projects")
        if (stored) {
          const parsed = JSON.parse(stored)
          if (Array.isArray(parsed) && parsed.length > 0) {
            const normalized = parsed.map(normalizeStoredProject).filter((p: Project) => p.id)
            const ids = new Set(normalized.map((p: Project) => p.id))
            const merged = [...normalized, ...sampleProjects.filter((sp) => !ids.has(sp.id))]
            setProjects(merged)
          }
        }
      } catch {}
    }
    loadProjects()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const projectScore = (r: any): number =>
    (Array.isArray(r?.scenes) ? r.scenes.length : 0) * 10 +
    (Array.isArray(r?.characters) ? r.characters.length : 0) * 5 +
    (Array.isArray(r?.locations) ? r.locations.length : 0) +
    (typeof r?.script === "string" && r.script.length > 100 ? 3 : 0)

  const handleImport = async () => {
    setImporting(true)
    setImportMsg("")
    try {
      const records = readLocalRecords().filter((p: any) => p && p.id && typeof p.title === "string")
      // Al migrar se funde el duplicado: por titulo se queda el registro
      // con mas contenido; el cascaron vacio pierde contra el real.
      const byTitle = new Map<string, any>()
      for (const r of records) {
        const key = r.title.trim().toLowerCase()
        const prev = byTitle.get(key)
        if (!prev || projectScore(r) > projectScore(prev)) byTitle.set(key, r)
      }
      const unique = Array.from(byTitle.values())
      let okCount = 0
      for (const record of unique) {
        const res = await fetch("/api/projects", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ record }),
        })
        const data = await res.json().catch(() => null)
        if (res.ok && data?.ok) okCount++
        else throw new Error(data?.detail || `Supabase respondió ${res.status}`)
      }
      try {
        localStorage.setItem("video_ia_migrated", "1")
      } catch {}
      setImportMsg(`${okCount} proyecto(s) subidos a Supabase. Ya viven en la base, no en este navegador.`)
      await loadCloud()
    } catch (e) {
      setImportMsg(e instanceof Error ? `No se pudo migrar: ${e.message}` : "No se pudo migrar")
    } finally {
      setImporting(false)
    }
  }

  const handleCreateProject = async () => {
    if (!newTitle.trim()) return
    const newId = Date.now().toString()
    const record = {
      id: newId,
      title: newTitle,
      genre: newGenre || "Sin género",
      duration: "corto",
      status: "draft",
      createdAt: new Date().toISOString(),
      logline: "",
      continuity_bible: "",
      gate_mode: "ask",
      script: "",
      scenes: [] as any[],
      characters: [] as any[],
      locations: [] as any[],
      director_chat: [] as any[],
      node_positions: {} as Record<string, unknown>,
    }
    // La base manda: se crea en Supabase; la copia local queda de respaldo
    // y ya no aplasta los registros completos de los demas proyectos.
    try {
      await fetch("/api/projects", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ record }),
      })
    } catch {}
    try {
      const records = readLocalRecords()
      records.unshift(record)
      localStorage.setItem("video_ia_projects", JSON.stringify(records))
    } catch {}

    const newProject: Project = {
      id: newId,
      title: record.title,
      genre: record.genre,
      duration: "0 min",
      status: "draft",
      createdAt: record.createdAt.split("T")[0],
      scenes: 0,
      characters: 0,
    }
    setProjects([newProject, ...projects])
    setNewTitle("")
    setNewGenre("")
    setShowNewProject(false)
    router.push(`/projects/${newId}`)
  }

  const handleDeleteProject = async (id: string) => {
    try {
      await fetch(`/api/projects/${id}`, { method: "DELETE" })
    } catch {}
    try {
      const records = readLocalRecords().filter((p: any) => String(p.id) !== String(id))
      localStorage.setItem("video_ia_projects", JSON.stringify(records))
    } catch {}
    setProjects(projects.filter((p) => p.id !== id))
  }

  return (
    <main className="min-h-screen bg-gradient-to-br from-slate-950 via-slate-900 to-slate-950">
      {/* Header */}
      <header className="border-b border-slate-800 bg-slate-950/50 backdrop-blur-sm">
        <div className="container mx-auto px-4 py-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-4">
              <Link href="/" className="flex items-center gap-2 text-slate-400 hover:text-white transition-colors">
                <ArrowLeft className="h-5 w-5" />
                <span>Inicio</span>
              </Link>
              <div className="h-6 w-px bg-slate-700" />
              <div className="flex items-center gap-3">
                <img src="/logo.svg" alt="Cinema IA Studio" className="h-7 w-7 rounded-md" />
                <h1 className="text-xl font-bold text-white">Mis Proyectos</h1>
              </div>
            </div>
            <div className="flex items-center gap-2">
              {localPending > 0 && (
                <button
                  onClick={handleImport}
                  disabled={importing}
                  className="flex items-center gap-2 px-4 py-2 bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-700 text-white rounded-lg transition-colors"
                >
                  <Upload className="h-4 w-4" />
                  {importing ? "Subiendo..." : `Subir mis proyectos a Supabase (${localPending})`}
                </button>
              )}
              <button
                onClick={() => setShowNewProject(true)}
                className="flex items-center gap-2 px-4 py-2 bg-cyan-600 hover:bg-cyan-700 text-white rounded-lg transition-colors"
              >
                <Plus className="h-4 w-4" />
                Nuevo Proyecto
              </button>
            </div>
          </div>
        </div>
      </header>

      <div className="container mx-auto px-4 py-8">
        {/* New Project Modal */}
        {showNewProject && (
          <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center z-50">
            <div className="bg-slate-900 border border-slate-700 rounded-2xl p-8 w-full max-w-md shadow-2xl">
              <h2 className="text-2xl font-bold text-white mb-6">Crear Nuevo Proyecto</h2>
              
              <div className="space-y-4">
                <div>
                  <label className="block text-sm font-medium text-slate-400 mb-2">Título del Proyecto</label>
                  <input
                    type="text"
                    value={newTitle}
                    onChange={(e) => setNewTitle(e.target.value)}
                    placeholder="Ej: Mi Cortometraje"
                    className="w-full px-4 py-3 bg-slate-800 border border-slate-700 rounded-lg text-white placeholder-slate-500 focus:outline-none focus:border-cyan-500 transition-colors"
                    autoFocus
                  />
                </div>
                
                <div>
                  <label className="block text-sm font-medium text-slate-400 mb-2">Género</label>
                  <select
                    value={newGenre}
                    onChange={(e) => setNewGenre(e.target.value)}
                    className="w-full px-4 py-3 bg-slate-800 border border-slate-700 rounded-lg text-white focus:outline-none focus:border-cyan-500 transition-colors"
                  >
                    <option value="">Seleccionar género</option>
                    <option value="Ciencia Ficción">Ciencia Ficción</option>
                    <option value="Thriller">Thriller</option>
                    <option value="Drama">Drama</option>
                    <option value="Comedia">Comedia</option>
                    <option value="Terror">Terror</option>
                    <option value="Documental">Documental</option>
                    <option value="Animación">Animación</option>
                    <option value="Fantasía">Fantasía</option>
                  </select>
                </div>
              </div>

              <div className="flex gap-3 mt-8">
                <button
                  onClick={() => setShowNewProject(false)}
                  className="flex-1 px-4 py-3 bg-slate-800 hover:bg-slate-700 text-white rounded-lg transition-colors"
                >
                  Cancelar
                </button>
                <button
                  onClick={handleCreateProject}
                  disabled={!newTitle.trim()}
                  className="flex-1 px-4 py-3 bg-cyan-600 hover:bg-cyan-700 disabled:bg-slate-700 disabled:text-slate-500 text-white rounded-lg transition-colors"
                >
                  Crear Proyecto
                </button>
              </div>
            </div>
          </div>
        )}

        <div className="flex items-center gap-3 mb-4 text-xs">
          <span className={`px-2 py-1 rounded-md ${cloudMode ? "bg-emerald-600/20 text-emerald-300" : "bg-amber-600/20 text-amber-300"}`}>
            {cloudMode ? "Fuente: Supabase — tus proyectos viven en la base" : "Fuente: este navegador — aún sin conexión a la base"}
          </span>
          {importMsg && <span className="text-slate-300">{importMsg}</span>}
        </div>

        {/* Stats */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-8">
          <div className="p-4 bg-slate-900/50 border border-slate-800 rounded-xl">
            <p className="text-slate-400 text-sm">Total Proyectos</p>
            <p className="text-3xl font-bold text-white mt-1">{projects.length}</p>
          </div>
          <div className="p-4 bg-slate-900/50 border border-slate-800 rounded-xl">
            <p className="text-slate-400 text-sm">En Producción</p>
            <p className="text-3xl font-bold text-cyan-400 mt-1">
              {projects.filter((p) => p.status === "production").length}
            </p>
          </div>
          <div className="p-4 bg-slate-900/50 border border-slate-800 rounded-xl">
            <p className="text-slate-400 text-sm">Completados</p>
            <p className="text-3xl font-bold text-emerald-400 mt-1">
              {projects.filter((p) => p.status === "completed").length}
            </p>
          </div>
          <div className="p-4 bg-slate-900/50 border border-slate-800 rounded-xl">
            <p className="text-slate-400 text-sm">Borradores</p>
            <p className="text-3xl font-bold text-slate-300 mt-1">
              {projects.filter((p) => p.status === "draft").length}
            </p>
          </div>
        </div>

        {/* Projects Grid */}
        {projects.length === 0 ? (
          <div className="text-center py-20">
            <Film className="h-16 w-16 text-slate-700 mx-auto mb-4" />
            <h3 className="text-xl font-semibold text-slate-400 mb-2">No hay proyectos aún</h3>
            <p className="text-slate-500 mb-6">Crea tu primer proyecto para comenzar</p>
            <button
              onClick={() => setShowNewProject(true)}
              className="px-6 py-3 bg-cyan-600 hover:bg-cyan-700 text-white rounded-lg transition-colors"
            >
              Crear Proyecto
            </button>
          </div>
        ) : (
          <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-6">
            {projects.map((project) => (
              <div
                key={project.id}
                className="group bg-slate-900/50 border border-slate-800 rounded-xl overflow-hidden hover:border-cyan-600/30 transition-all"
              >
                {/* Project Thumbnail Placeholder */}
                <div className="h-40 bg-gradient-to-br from-slate-800 to-slate-900 flex items-center justify-center relative">
                  <Video className="h-12 w-12 text-slate-700 group-hover:text-cyan-600/50 transition-colors" />
                  <div className="absolute top-3 right-3">
                    <span className={`px-2 py-1 rounded-full text-xs font-medium ${(statusColors[project.status] || statusColors.draft)}`}>
                      {(statusLabels[project.status] || statusLabels.draft)}
                    </span>
                  </div>
                  <button
                    onClick={() => router.push(`/projects/${project.id}`)}
                    className="absolute inset-0 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity bg-black/40 cursor-pointer"
                  >
                    <div className="h-14 w-14 bg-cyan-600 rounded-full flex items-center justify-center shadow-lg shadow-cyan-600/30">
                      <Play className="h-6 w-6 text-white ml-1" fill="white" />
                    </div>
                  </button>
                </div>

                {/* Project Info */}
                <div className="p-5">
                  <h3
                    onClick={() => router.push(`/projects/${project.id}`)}
                    className="text-lg font-semibold text-white mb-1 cursor-pointer hover:text-cyan-400 transition-colors"
                  >
                    {project.title}
                  </h3>
                  <p className="text-slate-400 text-sm mb-4">{project.genre}</p>
                  
                  <div className="flex items-center gap-4 text-xs text-slate-500 mb-4">
                    <span className="flex items-center gap-1">
                      <Calendar className="h-3 w-3" />
                      {project.createdAt}
                    </span>
                    <span className="flex items-center gap-1">
                      <Clock className="h-3 w-3" />
                      {project.duration}
                    </span>
                  </div>

                  <div className="flex items-center gap-3 mb-4">
                    <div className="flex items-center gap-1 px-2 py-1 bg-slate-800 rounded-md">
                      <Video className="h-3 w-3 text-cyan-400" />
                      <span className="text-xs text-slate-300">{project.scenes} escenas</span>
                    </div>
                    <div className="flex items-center gap-1 px-2 py-1 bg-slate-800 rounded-md">
                      <ImageIcon className="h-3 w-3 text-purple-400" />
                      <span className="text-xs text-slate-300">{project.characters} personajes</span>
                    </div>
                  </div>

                  <div className="flex gap-2">
                    <button
                      onClick={() => router.push(`/projects/${project.id}`)}
                      className="flex-1 flex items-center justify-center gap-2 px-3 py-2 bg-cyan-600/10 hover:bg-cyan-600/20 text-cyan-400 rounded-lg transition-colors text-sm font-medium cursor-pointer"
                    >
                      <Settings className="h-4 w-4" />
                      Editar
                    </button>
                    <button
                      onClick={() => handleDeleteProject(project.id)}
                      className="px-3 py-2 bg-slate-800 hover:bg-red-600/20 text-slate-400 hover:text-red-400 rounded-lg transition-colors"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </main>
  )
}
