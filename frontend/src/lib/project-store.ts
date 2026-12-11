// Traduccion entre el registro del estudio (la forma que usan la lista y el
// panel) y las tablas de Supabase. Una sola fuente de verdad: Supabase.
// El registro sigue siendo la unidad de trabajo; las tablas, su guardado.

import { sb, enc } from "./supabase-server"

type AnyRec = Record<string, any>

const arr = (v: any): any[] => (Array.isArray(v) ? v : [])
const str = (v: any, fallback = ""): string => (typeof v === "string" ? v : fallback)
const num = (v: any, fallback = 0): number => {
  const n = Number(v)
  return Number.isFinite(n) ? n : fallback
}

function projectRow(r: AnyRec) {
  return {
    client_id: String(r.id),
    title: str(r.title, "Sin titulo"),
    genre: str(r.genre),
    duration: str(r.duration),
    status: str(r.status, "draft"),
    logline: str(r.logline),
    continuity_bible: str(r.continuity_bible),
    gate_mode: r.gate_mode === "auto" ? "auto" : "ask",
    script: str(r.script),
    from_script: Boolean(r.from_script),
    director_chat: arr(r.director_chat),
    node_positions:
      r.node_positions && typeof r.node_positions === "object" ? r.node_positions : {},
    updated_at: new Date().toISOString(),
  }
}

function sceneRow(s: AnyRec, i: number) {
  return {
    client_id: String(s.id || `s${i + 1}`),
    number: num(s.number, i + 1),
    title: str(s.title),
    slugline: str(s.slugline),
    summary: str(s.summary),
    action: str(s.action),
    prompt: str(s.prompt),
    status: str(s.status, "pending"),
    approved: Boolean(s.approved),
    duration_sec: num(s.durationSec ?? s.duration_sec, 6),
    location: str(s.location),
    time_of_day: str(s.time_of_day),
    characters_present: arr(s.characters_present),
    dialogues: arr(s.dialogues),
    camera: s.camera && typeof s.camera === "object" ? s.camera : {},
    visual_intention: str(s.visual_intention),
    verbal_intention: str(s.verbal_intention),
    wardrobe_continuity: str(s.wardrobe_continuity),
    continuity_in: str(s.continuity_in),
    continuity_out: str(s.continuity_out),
    mood: str(s.mood),
    production_script: str(s.production_script),
  }
}

function characterRow(c: AnyRec, i: number) {
  return {
    client_id: String(c.id || `c${i + 1}`),
    ord: i,
    name: str(c.name, `Personaje ${i + 1}`),
    role: str(c.role),
    prompt: str(c.prompt),
    appearance: str(c.appearance),
    wardrobe: str(c.wardrobe),
    voice_type: str(c.voice_type),
    image: str(c.image || c.image_url),
  }
}

function locationRow(l: AnyRec, i: number) {
  return {
    ord: i,
    name: str(l.name, "Locación"),
    time_of_day: str(l.time_of_day),
    description: str(l.description),
    lighting: str(l.lighting),
    atmosphere: str(l.atmosphere),
  }
}

export function rowsToRecord(p: AnyRec, rawScenes: AnyRec[], rawChars: AnyRec[], rawLocs: AnyRec[]) {
  // Blindaje contra filas duplicadas: si dos guardados se cruzaron en el
  // servidor, cada hijo cuenta una sola vez (por su client_id).
  const dedupe = (rows: AnyRec[], key: (r: AnyRec) => string) => {
    const seen = new Set<string>()
    return rows.filter((r) => {
      const k = key(r)
      if (!k || seen.has(k)) return false
      seen.add(k)
      return true
    })
  }
  const scenes = dedupe(rawScenes, (r) => String(r.client_id || ""))
  const chars = dedupe(rawChars, (r) => String(r.client_id || ""))
  const locs = dedupe(rawLocs, (r) => `${r.name || ""}|${r.time_of_day || ""}`)
  return {
    id: p.client_id,
    title: p.title,
    genre: p.genre || "",
    duration: p.duration || "corto",
    status: p.status || "draft",
    createdAt: p.created_at,
    updatedAt: p.updated_at,
    logline: p.logline || "",
    continuity_bible: p.continuity_bible || "",
    gate_mode: p.gate_mode === "auto" ? "auto" : "ask",
    script: p.script || "",
    from_script: Boolean(p.from_script),
    director_chat: arr(p.director_chat),
    node_positions: p.node_positions || {},
    scenes: scenes.map((s) => ({
      id: s.client_id || "",
      number: s.number,
      title: s.title || "",
      prompt: s.prompt || "",
      status: s.status || "pending",
      approved: Boolean(s.approved),
      durationSec: num(s.duration_sec, 6),
      slugline: s.slugline || "",
      location: s.location || "",
      time_of_day: s.time_of_day || "",
      summary: s.summary || "",
      action: s.action || "",
      characters_present: arr(s.characters_present),
      dialogues: arr(s.dialogues),
      camera: s.camera || {},
      visual_intention: s.visual_intention || "",
      verbal_intention: s.verbal_intention || "",
      wardrobe_continuity: s.wardrobe_continuity || "",
      continuity_in: s.continuity_in || "",
      continuity_out: s.continuity_out || "",
      mood: s.mood || "",
      production_script: s.production_script || "",
    })),
    characters: chars.map((c) => ({
      id: c.client_id || "",
      name: c.name || "",
      role: c.role || "",
      prompt: c.prompt || "",
      appearance: c.appearance || "",
      wardrobe: c.wardrobe || "",
      voice_type: c.voice_type || "",
      image: c.image || "",
    })),
    locations: locs.map((l) => ({
      name: l.name || "",
      time_of_day: l.time_of_day || "",
      description: l.description || "",
      lighting: l.lighting || "",
      atmosphere: l.atmosphere || "",
    })),
  }
}

async function getProjectRow(clientId: string): Promise<AnyRec | null> {
  const rows = await sb(`projects?client_id=eq.${enc(clientId)}&select=*`)
  return Array.isArray(rows) && rows.length ? rows[0] : null
}

export async function listProjectSummaries() {
  let rows: AnyRec[] = []
  try {
    rows = await sb(
      "projects?select=*,scenes(count),characters(count)&order=updated_at.desc",
    )
  } catch {
    rows = await sb("projects?select=*&order=updated_at.desc")
  }
  return (rows || []).map((p) => ({
    id: p.client_id,
    title: p.title,
    genre: p.genre || "Sin género",
    duration: p.duration || "corto",
    status: p.status || "draft",
    createdAt: p.created_at,
    scenes: Array.isArray(p.scenes) ? num(p.scenes[0]?.count, 0) : 0,
    characters: Array.isArray(p.characters) ? num(p.characters[0]?.count, 0) : 0,
  }))
}

export async function getFullProject(clientId: string) {
  const p = await getProjectRow(clientId)
  if (!p) return null
  const [scenes, chars, locs] = await Promise.all([
    sb(`scenes?project_id=eq.${p.id}&select=*&order=number.asc`),
    sb(`characters?project_id=eq.${p.id}&select=*&order=ord.asc`),
    sb(`locations?project_id=eq.${p.id}&select=*&order=ord.asc`),
  ])
  return rowsToRecord(p, arr(scenes), arr(chars), arr(locs))
}

export async function upsertProject(record: AnyRec): Promise<string> {
  const clientId = String(record?.id || "")
  if (!clientId) throw new Error("El registro no trae id")
  const row = projectRow(record)
  const existing = await getProjectRow(clientId)
  let project: AnyRec
  if (existing) {
    const updated = await sb(`projects?id=eq.${existing.id}`, {
      method: "PATCH",
      body: JSON.stringify(row),
      prefer: "return=representation",
    })
    project = Array.isArray(updated) ? updated[0] : existing
  } else {
    const created = await sb("projects", {
      method: "POST",
      body: JSON.stringify({
        ...row,
        created_at: record.createdAt || record.created_at || new Date().toISOString(),
      }),
      prefer: "return=representation",
    })
    project = Array.isArray(created) ? created[0] : null
  }
  if (!project?.id) throw new Error("Supabase no devolvió el proyecto guardado")
  const pid = project.id

  // Los hijos se reemplazan completos: el registro manda.
  await sb(`scenes?project_id=eq.${pid}`, { method: "DELETE" })
  await sb(`characters?project_id=eq.${pid}`, { method: "DELETE" })
  await sb(`locations?project_id=eq.${pid}`, { method: "DELETE" })

  const sceneRows = arr(record.scenes).map((s, i) => ({ ...sceneRow(s, i), project_id: pid }))
  if (sceneRows.length) await sb("scenes", { method: "POST", body: JSON.stringify(sceneRows) })
  const charRows = arr(record.characters).map((c, i) => ({ ...characterRow(c, i), project_id: pid }))
  if (charRows.length) await sb("characters", { method: "POST", body: JSON.stringify(charRows) })
  const locRows = arr(record.locations).map((l, i) => ({ ...locationRow(l, i), project_id: pid }))
  if (locRows.length) await sb("locations", { method: "POST", body: JSON.stringify(locRows) })

  return clientId
}

export async function deleteProject(clientId: string): Promise<boolean> {
  const existing = await getProjectRow(clientId)
  if (!existing) return false
  await sb(`projects?id=eq.${existing.id}`, { method: "DELETE" })
  return true
}
