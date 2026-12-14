import { NextRequest, NextResponse } from "next/server"
import { sb, enc, SupabaseError, storageUpload } from "@/lib/supabase-server"
import { motorBaseUrl, motorPoll, motorDownload } from "@/lib/motor"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"
export const maxDuration = 120

// Estado de un trabajo del motor. Si el ComfyUI ya termino, esta ruta baja
// el video, lo guarda en Supabase Storage (bucket "videos") y marca el
// trabajo done con su URL: el clip queda producido de forma permanente.

function fail(error: unknown) {
  if (error instanceof SupabaseError) {
    return NextResponse.json({ ok: false, detail: error.message }, { status: error.status })
  }
  const message = error instanceof Error ? error.message : "Error al consultar el trabajo"
  return NextResponse.json({ ok: false, detail: message }, { status: 500 })
}

export async function GET(req: NextRequest) {
  try {
    const jobId = req.nextUrl.searchParams.get("job") || ""
    if (!jobId) {
      return NextResponse.json({ ok: false, detail: "Falta el id del trabajo" }, { status: 400 })
    }
    const rows = await sb(`render_jobs?id=eq.${enc(jobId)}&select=*`)
    if (!Array.isArray(rows) || !rows.length) {
      return NextResponse.json({ ok: false, detail: "Trabajo no encontrado" }, { status: 404 })
    }
    const job = rows[0]
    if (job.status === "done") {
      return NextResponse.json({ ok: true, job, video_url: job.result?.video_url || "" })
    }
    const promptId = job.payload?.prompt_id
    if (!promptId || !motorBaseUrl()) {
      return NextResponse.json({ ok: true, job })
    }
    const poll = await motorPoll(String(promptId))
    if (poll.state === "running") {
      return NextResponse.json({ ok: true, job })
    }
    if (poll.state === "error") {
      const result = { error: poll.detail }
      await sb(`render_jobs?id=eq.${enc(jobId)}`, {
        method: "PATCH",
        body: JSON.stringify({ status: "error", result, updated_at: new Date().toISOString() }),
      })
      return NextResponse.json({ ok: true, job: { ...job, status: "error", result } })
    }
    const bytes = await motorDownload(poll.file)
    const path = `${job.payload?.project_client_id || "sin-proyecto"}/${job.scene_client_id || "clip"}-${jobId}.mp4`
    const videoUrl = await storageUpload("videos", path, bytes, "video/mp4")
    const result = { video_url: videoUrl, file: poll.file }
    await sb(`render_jobs?id=eq.${enc(jobId)}`, {
      method: "PATCH",
      body: JSON.stringify({ status: "done", result, updated_at: new Date().toISOString() }),
    })
    return NextResponse.json({ ok: true, job: { ...job, status: "done", result }, video_url: videoUrl })
  } catch (e) {
    return fail(e)
  }
}
