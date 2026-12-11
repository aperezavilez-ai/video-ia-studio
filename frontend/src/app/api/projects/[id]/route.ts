import { NextRequest, NextResponse } from "next/server"
import { supabaseConfig, SupabaseError } from "@/lib/supabase-server"
import { getFullProject, upsertProject, deleteProject } from "@/lib/project-store"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

function fail(error: unknown) {
  if (error instanceof SupabaseError) {
    return NextResponse.json({ ok: false, detail: error.message }, { status: error.status })
  }
  const message = error instanceof Error ? error.message : "Error en /api/projects/[id]"
  return NextResponse.json({ ok: false, detail: message }, { status: 500 })
}

function notConfigured() {
  return NextResponse.json(
    { ok: false, detail: "Supabase no configurado (falta SUPABASE_SERVICE_ROLE_KEY)" },
    { status: 503 },
  )
}

// GET /api/projects/{client_id} -> el registro completo del estudio
export async function GET(_req: NextRequest, { params }: { params: { id: string } }) {
  try {
    if (!supabaseConfig().configured) return notConfigured()
    const record = await getFullProject(params.id)
    if (!record) {
      return NextResponse.json({ ok: false, detail: "Proyecto no encontrado en Supabase" }, { status: 404 })
    }
    return NextResponse.json({ ok: true, record })
  } catch (error) {
    return fail(error)
  }
}

// PUT /api/projects/{client_id} { record } -> guarda el estado completo
export async function PUT(req: NextRequest, { params }: { params: { id: string } }) {
  try {
    if (!supabaseConfig().configured) return notConfigured()
    const body = await req.json().catch(() => null)
    const record = body?.record || body
    if (!record || typeof record !== "object") {
      return NextResponse.json({ ok: false, detail: "Se espera el registro del proyecto" }, { status: 400 })
    }
    const id = await upsertProject({ ...record, id: params.id })
    return NextResponse.json({ ok: true, id })
  } catch (error) {
    return fail(error)
  }
}

// DELETE /api/projects/{client_id}
export async function DELETE(_req: NextRequest, { params }: { params: { id: string } }) {
  try {
    if (!supabaseConfig().configured) return notConfigured()
    const removed = await deleteProject(params.id)
    return NextResponse.json({ ok: true, removed })
  } catch (error) {
    return fail(error)
  }
}
