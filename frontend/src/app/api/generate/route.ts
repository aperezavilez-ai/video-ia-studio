import { NextRequest, NextResponse } from "next/server"
import { getFullProject } from "@/lib/project-store"
import { sb, enc, SupabaseError } from "@/lib/supabase-server"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"
export const maxDuration = 60

// COMPUERTA DE AUTORIZACION — verdad del servidor (Fase 4).
// Un clip solo entra a la cola del motor (render_jobs) si la BASE lo marca
// aprobado. El navegador puede pedir lo que sea: la base manda. Si el plan
// se aprobo en pantalla pero aun no se guardo, la compuerta lo rechaza y
// el mensaje lo dice.

function fail(error: unknown) {
  if (error instanceof SupabaseError) {
    return NextResponse.json({ ok: false, detail: error.message }, { status: error.status })
  }
  const message = error instanceof Error ? error.message : "Error en /api/generate"
  return NextResponse.json({ ok: false, detail: message }, { status: 500 })
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}))
    const projectId = String(body?.projectId || "")
    const sceneId = String(body?.sceneId || "")
    if (!projectId || !sceneId) {
      return NextResponse.json(
        { ok: false, detail: "Faltan projectId o sceneId" },
        { status: 400 },
      )
    }
    const project = await getFullProject(projectId)
    if (!project) {
      return NextResponse.json({ ok: false, detail: "Proyecto no encontrado en la base" }, { status: 404 })
    }
    const scene: any = (project.scenes || []).find((s: any) => String(s.id) === sceneId)
    if (!scene) {
      return NextResponse.json({ ok: false, detail: "El clip no existe en la base" }, { status: 404 })
    }
    if (!scene.approved) {
      return NextResponse.json(
        {
          ok: false,
          detail:
            "Compuerta: el clip no esta aprobado en la base y el motor no lo recibe. Aprueba su plan y pulsa Guardar primero.",
        },
        { status: 403 },
      )
    }
    // Referencias que alimentan al motor: personajes presentes en el clip
    // que ya tienen foto en la biblia, en el orden del clip.
    const present: string[] = Array.isArray(scene.characters_present) ? scene.characters_present : []
    const references = present
      .map((name) => (project.characters || []).find((c: any) => c.name === name))
      .filter((c: any) => c && c.image)
      .map((c: any) => ({ name: c.name, image: c.image }))
    const payload = {
      project_client_id: projectId,
      scene_client_id: sceneId,
      scene_number: scene.number,
      title: scene.title || "",
      prompt: scene.production_script || scene.prompt || "",
      duration_sec: scene.durationSec || 6,
      references,
      motor: process.env.MOTOR_BASE_URL ? "configurado" : "sin_configurar",
    }
    const rows = await sb(`projects?client_id=eq.${enc(projectId)}&select=id`)
    const projectUuid = Array.isArray(rows) && rows.length ? rows[0].id : null
    const created = await sb("render_jobs", {
      method: "POST",
      body: JSON.stringify({
        project_id: projectUuid,
        scene_client_id: sceneId,
        status: "queued",
        payload,
      }),
      prefer: "return=representation",
    })
    const job = Array.isArray(created) ? created[0] : created
    return NextResponse.json({ ok: true, job, references: references.length })
  } catch (e) {
    return fail(e)
  }
}

export async function GET(req: NextRequest) {
  try {
    // ?project=<id>: el ultimo trabajo de cada clip del proyecto (el panel
    // lo usa para mostrar que clips ya tienen video y en que estado van).
    const projectId = req.nextUrl.searchParams.get("project") || ""
    if (projectId) {
      const rows = await sb(
        `render_jobs?payload->>project_client_id=eq.${enc(projectId)}&select=*&order=created_at.desc&limit=200`,
      )
      const seen = new Set<string>()
      const jobs = (Array.isArray(rows) ? rows : []).filter((j: any) => {
        const k = String(j.scene_client_id || "")
        if (!k || seen.has(k)) return false
        seen.add(k)
        return true
      })
      return NextResponse.json({ ok: true, jobs })
    }
    const jobId = req.nextUrl.searchParams.get("job") || ""
    if (!jobId) {
      return NextResponse.json({ ok: false, detail: "Falta el id del trabajo" }, { status: 400 })
    }
    const rows = await sb(`render_jobs?id=eq.${enc(jobId)}&select=*`)
    if (!Array.isArray(rows) || !rows.length) {
      return NextResponse.json({ ok: false, detail: "Trabajo no encontrado" }, { status: 404 })
    }
    return NextResponse.json({ ok: true, job: rows[0] })
  } catch (e) {
    return fail(e)
  }
}
