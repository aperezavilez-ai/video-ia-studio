import { NextRequest, NextResponse } from "next/server"
import { getFullProject } from "@/lib/project-store"
import { storageUpload, SupabaseError } from "@/lib/supabase-server"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"
export const maxDuration = 60

// Subida de la foto de referencia de un personaje (Fase Referencias).
// El archivo vive en Supabase Storage (bucket "referencias"); la URL publica
// queda en characters.image del registro cuando el panel guarda. La ruta
// valida contra la base: proyecto y personaje deben existir.

const TIPOS: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/gif": "gif",
}

function fail(error: unknown) {
  if (error instanceof SupabaseError) {
    return NextResponse.json({ ok: false, detail: error.message }, { status: error.status })
  }
  const message = error instanceof Error ? error.message : "Error al subir la referencia"
  return NextResponse.json({ ok: false, detail: message }, { status: 500 })
}

export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  try {
    let form: FormData
    try {
      form = await req.formData()
    } catch {
      return NextResponse.json(
        { ok: false, detail: "Se esperaba un formulario con la foto (multipart)" },
        { status: 400 },
      )
    }
    const file = form.get("file")
    const characterId = String(form.get("characterId") || "")
    if (!(file instanceof File)) {
      return NextResponse.json({ ok: false, detail: "Falta el archivo de la foto" }, { status: 400 })
    }
    if (!characterId) {
      return NextResponse.json({ ok: false, detail: "Falta el personaje" }, { status: 400 })
    }
    const ext = TIPOS[file.type]
    if (!ext) {
      return NextResponse.json(
        { ok: false, detail: "Formato no soportado: usa JPG, PNG, WEBP o GIF" },
        { status: 400 },
      )
    }
    if (file.size > 8 * 1024 * 1024) {
      return NextResponse.json({ ok: false, detail: "La foto pesa mas de 8 MB" }, { status: 400 })
    }
    const project = await getFullProject(params.id)
    if (!project) {
      return NextResponse.json({ ok: false, detail: "Proyecto no encontrado en la base" }, { status: 404 })
    }
    const character = (project.characters || []).find((c: any) => String(c.id) === characterId)
    if (!character) {
      return NextResponse.json({ ok: false, detail: "Personaje no encontrado en la base" }, { status: 404 })
    }
    const bytes = new Uint8Array(await file.arrayBuffer())
    const path = `${params.id}/${characterId}.${ext}`
    const url = await storageUpload("referencias", path, bytes, file.type)
    // ?v= rompe la cache del navegador cuando se reemplaza la foto.
    return NextResponse.json({ ok: true, url: `${url}?v=${Date.now()}` })
  } catch (e) {
    return fail(e)
  }
}
