import { NextRequest, NextResponse } from "next/server"
import { supabaseConfig, SupabaseError } from "@/lib/supabase-server"
import { listProjectSummaries, upsertProject } from "@/lib/project-store"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

function fail(error: unknown) {
  if (error instanceof SupabaseError) {
    return NextResponse.json({ ok: false, detail: error.message }, { status: error.status })
  }
  const message = error instanceof Error ? error.message : "Error en /api/projects"
  return NextResponse.json({ ok: false, detail: message }, { status: 500 })
}

// GET /api/projects -> lista de proyectos desde Supabase (unica fuente)
export async function GET() {
  try {
    if (!supabaseConfig().configured) {
      return NextResponse.json(
        { ok: false, detail: "Supabase no configurado (falta SUPABASE_SERVICE_ROLE_KEY)" },
        { status: 503 },
      )
    }
    const projects = await listProjectSummaries()
    return NextResponse.json({ ok: true, projects })
  } catch (error) {
    return fail(error)
  }
}

// POST /api/projects { record } -> crea o reemplaza el proyecto completo.
// Lo usan la migracion desde el navegador, /projects/new y la lista.
export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => null)
    const record = body?.record || body
    if (!record || typeof record !== "object" || !record.id) {
      return NextResponse.json(
        { ok: false, detail: "Se espera el registro completo del proyecto con su id" },
        { status: 400 },
      )
    }
    const id = await upsertProject(record)
    return NextResponse.json({ ok: true, id })
  } catch (error) {
    return fail(error)
  }
}
