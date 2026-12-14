import { NextRequest, NextResponse } from "next/server"
import {
  DIRECTOR_SYSTEM_PROMPT,
  summarizeAction,
  type DirectorAction,
} from "@/lib/director-skills"
import { callMeaiChain, meaiApiKey } from "@/lib/meai"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"
export const maxDuration = 300

type ChatMessage = { role: string; content: string }

const str = (v: unknown, max = 2000): string | undefined => {
  if (typeof v !== "string") return undefined
  const t = v.trim()
  return t ? t.slice(0, max) : undefined
}

// Contexto COMPACTO para el Director: con el guion completo por clip el
// proyecto real pesaba 12.000 caracteres y el modelo no respondia en 35 s.
// El Director trabaja con numeros, titulos, resumenes y estados; el texto
// largo vive en el panel, no en el prompt.
function compactProject(project: any) {
  const clips = (Array.isArray(project?.clips) ? project.clips : []).map((c: any) => ({
    numero: c.number,
    titulo: String(c.title || c.slugline || "").slice(0, 120),
    resumen: String(c.summary || "").slice(0, 220),
    duracion_seg: c.duration_sec ?? c.durationSec,
    aprobado: !!c.approved,
    plano: c.shot_type || c.shotType || undefined,
    movimiento: c.movement || undefined,
    mood: c.mood || undefined,
    prompt: String(c.prompt || "").slice(0, 160) || undefined,
  }))
  const characters = (Array.isArray(project?.characters) ? project.characters : []).map((c: any) => ({
    nombre: c.name,
    rol: String(c.role || "").slice(0, 100) || undefined,
    apariencia: String(c.appearance || "").slice(0, 140) || undefined,
  }))
  const locations = (Array.isArray(project?.locations) ? project.locations : []).map((l: any) =>
    typeof l === "string" ? l : `${l.name || ""}${l.time_of_day ? ` (${l.time_of_day})` : ""}`,
  )
  return {
    titulo: project?.title,
    genero: project?.genre,
    formato: project?.format,
    tono: project?.tone,
    biblia: String(project?.bible_notes || project?.bibleNotes || "").slice(0, 800) || undefined,
    clips,
    personajes: characters,
    locaciones: locations,
  }
}

// Valida una accion del protocolo contra el estado real del proyecto.
function validateAction(tipo: string, args: any, project: any): DirectorAction | null {
  const clipNumbers = new Set<number>(
    (Array.isArray(project?.clips) ? project.clips : []).map((c: any) => Number(c.number)),
  )
  const charNames = new Set<string>(
    (Array.isArray(project?.characters) ? project.characters : []).map((c: any) =>
      String(c.name || "").trim().toLowerCase(),
    ),
  )
  const numero = Number(args?.numero)
  switch (tipo) {
    case "aprobar_clip":
      return clipNumbers.has(numero) ? { type: "aprobar_clip", numero } : null
    case "quitar_aprobacion":
      return clipNumbers.has(numero) ? { type: "quitar_aprobacion", numero } : null
    case "editar_clip": {
      if (!clipNumbers.has(numero)) return null
      const src = args?.cambios && typeof args.cambios === "object" ? args.cambios : args
      const cambios: Record<string, unknown> = {}
      const map: Record<string, string> = {
        prompt: "prompt",
        resumen: "summary",
        plano: "shot_type",
        movimiento: "movement",
        mood: "mood",
        intencion_visual: "visual_intention",
        intencion_verbal: "verbal_intention",
        continuidad_vestuario: "wardrobe_continuity",
        continuidad_entra: "continuity_in",
        continuidad_sale: "continuity_out",
      }
      for (const [from, to] of Object.entries(map)) {
        const v = str(src?.[from])
        if (v !== undefined) cambios[to] = v
      }
      const dur = Number(src?.duracion_seg)
      if (Number.isFinite(dur) && dur >= 2 && dur <= 30) cambios.durationSec = Math.round(dur)
      return Object.keys(cambios).length ? { type: "editar_clip", numero, cambios } : null
    }
    case "crear_personaje": {
      const nombre = str(args?.nombre, 120)
      if (!nombre || charNames.has(nombre.toLowerCase())) return null
      return {
        type: "crear_personaje",
        personaje: {
          name: nombre,
          role: str(args?.rol, 200),
          appearance: str(args?.apariencia),
          wardrobe: str(args?.vestuario),
        },
      }
    }
    case "editar_personaje": {
      const nombre = str(args?.nombre, 120)
      if (!nombre || !charNames.has(nombre.toLowerCase())) return null
      const src = args?.cambios && typeof args.cambios === "object" ? args.cambios : args
      const cambios: Record<string, unknown> = {}
      const map: Record<string, string> = {
        rol: "role",
        apariencia: "appearance",
        vestuario: "wardrobe",
        prompt: "prompt",
      }
      for (const [from, to] of Object.entries(map)) {
        const v = str(src?.[from])
        if (v !== undefined) cambios[to] = v
      }
      return Object.keys(cambios).length ? { type: "editar_personaje", nombre, cambios } : null
    }
    case "agregar_clip": {
      const titulo = str(args?.titulo, 200)
      if (!titulo) return null
      const dur = Number(args?.duracion_seg)
      return {
        type: "agregar_clip",
        clip: {
          title: titulo,
          summary: str(args?.resumen),
          durationSec: Number.isFinite(dur) && dur >= 2 && dur <= 30 ? Math.round(dur) : 6,
        },
      }
    }
    case "actualizar_biblia": {
      const texto = str(args?.texto, 8000)
      return texto !== undefined ? { type: "actualizar_biblia", texto } : null
    }
    default:
      return null
  }
}

// Extrae el bloque ```acciones [...]``` de la respuesta y lo separa del texto.
function extractActions(content: string, project: any): { text: string; actions: DirectorAction[] } {
  const actions: DirectorAction[] = []
  const text = content
    .replace(/```(?:acciones|json)\s*([\s\S]*?)```/gi, (_m, block: string) => {
      try {
        const parsed = JSON.parse(block.trim())
        const list = Array.isArray(parsed) ? parsed : [parsed]
        for (const item of list) {
          if (item && typeof item === "object") {
            const a = validateAction(String(item.tipo || ""), item, project)
            if (a) actions.push(a)
          }
        }
      } catch {
        // Bloque ilegible: se ignora y la respuesta vale como conversacion.
      }
      return ""
    })
    .trim()
  return { text, actions: actions.slice(0, 8) }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json()
    const messages: ChatMessage[] = Array.isArray(body?.messages) ? body.messages : []
    const project = body?.project || {}

    if (!meaiApiKey()) {
      return NextResponse.json(
        { ok: false, detail: "ME AI no está configurado en el servidor (falta la variable MEAI_API_KEY)." },
        { status: 503 },
      )
    }
    if (!messages.length) {
      return NextResponse.json({ ok: false, detail: "Sin mensajes." }, { status: 400 })
    }

    const convo: any[] = [
      {
        role: "system",
        content:
          DIRECTOR_SYSTEM_PROMPT +
          "\n\nCONTEXTO DEL PROYECTO (JSON):\n" +
          JSON.stringify(compactProject(project)).slice(0, 9000),
      },
      ...messages
        .filter((m) => m && typeof m.content === "string" && (m.role === "user" || m.role === "assistant"))
        .slice(-16)
        .map((m) => ({ role: m.role, content: m.content.slice(0, 4000) })),
    ]

    const startedAt = Date.now()
    let content = ""
    try {
      const result = await callMeaiChain({
        purpose: "chat",
        messages: convo,
        temperature: 0.4,
        maxTokens: 1800,
        budgetMs: 230_000,
        attemptMs: 100_000,
      })
      content = result.payload?.choices?.[0]?.message?.content || ""
    } catch (e) {
      const msg = e instanceof Error ? e.message : "error de red"
      return NextResponse.json(
        {
          ok: false,
          detail: `${msg}. Tu mensaje quedo guardado: reintenta en un momento.`,
        },
        { status: 502 },
      )
    }

    let extracted = extractActions(content, project)

    // Cumplimiento del protocolo: si el autor pidio un cambio y la respuesta
    // llego sin bloque de acciones, el cambio NO ocurrio aunque el texto lo
    // afirme. Una llamada mas (por la cadena) exige el bloque o la negacion.
    const lastUser = [...messages].reverse().find((m) => m?.role === "user")?.content || ""
    const pideCambio =
      /\b(aprueba|aprob|desaprueba|quita|edita|cambia|ajusta|modifica|crea|agrega|anade|actualiza|borra|elimina)\b/i.test(
        lastUser,
      )
    if (!extracted.actions.length && pideCambio) {
      const remaining = 280_000 - (Date.now() - startedAt)
      if (remaining > 8_000) {
        try {
          const follow = await callMeaiChain({
            purpose: "chat",
            messages: [
              ...convo,
              { role: "assistant", content },
              {
                role: "system",
                content:
                  "Tu respuesta no incluyo el bloque de acciones, asi que el cambio NO se ejecuto. Si de verdad corresponde ejecutar el cambio que el autor pidio, responde SOLO con el bloque de acciones en el formato del protocolo, sin ningun otro texto. Si no ejecutaste ningun cambio, responde solo: SIN_ACCIONES",
              },
            ],
            temperature: 0.2,
            maxTokens: 900,
            budgetMs: remaining,
            attemptMs: 60_000,
          })
          const followContent = follow.payload?.choices?.[0]?.message?.content || ""
          if (followContent && !followContent.includes("SIN_ACCIONES")) {
            const again = extractActions(followContent, project)
            if (again.actions.length) extracted = { text: extracted.text, actions: again.actions }
          }
        } catch {
          // Sin bloque no hay ejecucion: la respuesta vale como conversacion.
        }
      }
    }

    const { text, actions } = extracted
    const reply =
      text ||
      (actions.length
        ? "Listo. " + actions.map((a) => summarizeAction(a)).join(". ") + "."
        : "Listo.")
    return NextResponse.json({
      ok: true,
      reply,
      actions: actions.map((a) => ({ ...a, resumen: summarizeAction(a) })),
    })
  } catch (error) {
    const message = error instanceof Error ? error.message : "Error en el chat del Director"
    return NextResponse.json({ ok: false, detail: message }, { status: 500 })
  }
}
