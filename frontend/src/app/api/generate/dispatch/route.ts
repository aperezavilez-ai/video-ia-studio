import { NextRequest, NextResponse } from "next/server"
import { sb, enc, SupabaseError } from "@/lib/supabase-server"
import { motorBaseUrl, buildH3Graph, motorUploadImage, motorSubmit } from "@/lib/motor"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"
export const maxDuration = 120

// Despacho al motor (Fase 5): toma un trabajo de la cola (ya autorizado por
// la compuerta) y lo manda al ComfyUI de Luis. Solo ENVIA: la generacion
// tarda minutos y el resultado se recoge en /api/generate/status.
// Sin MOTOR_BASE_URL el trabajo se queda en la cola, sin tocar la red.

function fail(error: unknown) {
  if (error instanceof SupabaseError) {
    return NextResponse.json({ ok: false, detail: error.message }, { status: error.status })
  }
  const message = error instanceof Error ? error.message : "Error al despachar al motor"
  return NextResponse.json({ ok: false, detail: message }, { status: 500 })
}

async function getJob(jobId: string) {
  const rows = await sb(`render_jobs?id=eq.${enc(jobId)}&select=*`)
  return Array.isArray(rows) && rows.length ? rows[0] : null
}

async function patchJob(jobId: string, patch: Record<string, any>) {
  await sb(`render_jobs?id=eq.${enc(jobId)}`, {
    method: "PATCH",
    body: JSON.stringify({ ...patch, updated_at: new Date().toISOString() }),
  })
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}))
    const jobId = String(body?.jobId || "")
    if (!jobId) {
      return NextResponse.json({ ok: false, detail: "Falta el id del trabajo" }, { status: 400 })
    }
    const job = await getJob(jobId)
    if (!job) {
      return NextResponse.json({ ok: false, detail: "Trabajo no encontrado" }, { status: 404 })
    }
    if (job.status === "done") {
      return NextResponse.json({ ok: true, job, video_url: job.result?.video_url || "" })
    }
    if (job.payload?.prompt_id) {
      return NextResponse.json({ ok: true, job, motor: "configurado", already: true })
    }
    if (!motorBaseUrl()) {
      return NextResponse.json({ ok: true, job, motor: "sin_configurar" })
    }
    try {
      // Referencias: se bajan de Storage y se suben al motor, en orden.
      const refs: any[] = Array.isArray(job.payload?.references) ? job.payload.references : []
      const names: string[] = []
      for (let i = 0; i < refs.length; i++) {
        const url = String(refs[i]?.image || "")
        if (!url) continue
        const res = await fetch(url)
        if (!res.ok) throw new Error(`No se pudo leer la referencia de ${refs[i]?.name || i + 1}`)
        const bytes = new Uint8Array(await res.arrayBuffer())
        const ext = (url.split("?")[0].split(".").pop() || "png").toLowerCase()
        names.push(await motorUploadImage(bytes, `ref_${jobId.slice(0, 8)}_${i + 1}.${ext}`))
      }
      const graph = buildH3Graph(job.payload, names)
      const promptId = await motorSubmit(graph)
      const payload = { ...job.payload, prompt_id: promptId, submitted_at: new Date().toISOString() }
      await patchJob(jobId, { status: "running", payload })
      return NextResponse.json({ ok: true, job: { ...job, status: "running", payload }, motor: "configurado" })
    } catch (e: any) {
      await patchJob(jobId, {
        status: "error",
        result: { error: e?.message || "Error al despachar" },
      }).catch(() => null)
      return NextResponse.json(
        { ok: false, detail: e?.message || "El motor no acepto el trabajo" },
        { status: 502 },
      )
    }
  } catch (e) {
    return fail(e)
  }
}
