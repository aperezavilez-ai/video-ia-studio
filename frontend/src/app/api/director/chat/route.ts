import { NextRequest, NextResponse } from "next/server"
import {
  DIRECTOR_SYSTEM_PROMPT,
  DIRECTOR_TOOLS,
  summarizeAction,
  type DirectorAction,
} from "@/lib/director-skills"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"
export const maxDuration = 60

type ChatMessage = { role: string; content: string }

function meaiConfig() {
  const baseUrl = (process.env.MEAI_BASE_URL || "https://api.meai.cloud/v1").replace(/\/$/, "")
  const apiKey = process.env.MEAI_API_KEY || ""
  // El Director usa el modelo rapido: heredar MEAI_MODEL (claude) lo dejaba
  // colgado en ME AI. MEAI_CHAT_MODEL puede fijar otro si se quiere.
  const model = process.env.MEAI_CHAT_MODEL || "deepseek-v4-pro"
  return { baseUrl, apiKey, model }
}

async function callMeai(
  baseUrl: string,
  apiKey: string,
  model: string,
  messages: unknown[],
  withTools: boolean,
  maxTokens = 1800,
  timeoutMs = 40_000,
): Promise<any> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const response = await fetch(`${baseUrl}/chat/completions`, {
      method: "POST",
      signal: controller.signal,
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        temperature: 0.4,
        max_tokens: maxTokens,
        messages,
        ...(withTools ? { tools: DIRECTOR_TOOLS, tool_choice: "auto" } : {}),
      }),
    })
    const detail = await response.text()
    if (!response.ok) throw new Error(`ME AI respondio ${response.status}: ${detail.slice(0, 200)}`)
    return JSON.parse(detail)
  } finally {
    clearTimeout(timer)
  }
}

const str = (v: unknown, max = 2000): string | undefined => {
  if (typeof v !== "string") return undefined
  const t = v.trim()
  return t ? t.slice(0, max) : undefined
}

function validateToolCall(name: string, args: any, project: any): DirectorAction | null {
  const clipNumbers = new Set<number>(
    (Array.isArray(project?.clips) ? project.clips : []).map((c: any) => Number(c.number)),
  )
  const charNames = new Set<string>(
    (Array.isArray(project?.characters) ? project.characters : []).map((c: any) =>
      String(c.name || "").trim().toLowerCase(),
    ),
  )
  const numero = Number(args?.numero)
  switch (name) {
    case "aprobar_clip":
      return clipNumbers.has(numero) ? { type: "aprobar_clip", numero } : null
    case "quitar_aprobacion":
      return clipNumbers.has(numero) ? { type: "quitar_aprobacion", numero } : null
    case "editar_clip": {
      if (!clipNumbers.has(numero)) return null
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
        const v = str(args?.[from])
        if (v !== undefined) cambios[to] = v
      }
      const dur = Number(args?.duracion_seg)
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
      const cambios: Record<string, unknown> = {}
      const map: Record<string, string> = {
        rol: "role",
        apariencia: "appearance",
        vestuario: "wardrobe",
        prompt: "prompt",
      }
      for (const [from, to] of Object.entries(map)) {
        const v = str(args?.[from])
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

export async function POST(req: NextRequest) {
  try {
    const body = await req.json()
    const messages: ChatMessage[] = Array.isArray(body?.messages) ? body.messages : []
    const project = body?.project || {}
    const { baseUrl, apiKey, model } = meaiConfig()

    if (!apiKey) {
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
          JSON.stringify(project).slice(0, 12000),
      },
      ...messages
        .filter((m) => m && typeof m.content === "string" && (m.role === "user" || m.role === "assistant"))
        .slice(-16)
        .map((m) => ({ role: m.role, content: m.content.slice(0, 4000) })),
    ]

    let payload: any
    try {
      payload = await callMeai(baseUrl, apiKey, model, convo, true)
    } catch {
      // El modelo no acepto herramientas: se conversa como antes, sin ejecutar.
      let secondError = ""
      payload = await callMeai(baseUrl, apiKey, model, convo, false, 1500, 40_000).catch((e) => {
        secondError = e instanceof Error ? e.message : "error de red"
        return null
      })
      if (!payload) {
        return NextResponse.json(
          {
            ok: false,
            detail:
              secondError === "AbortError" || secondError.includes("abort")
                ? "ME AI tardo mas de 25 s en responder."
                : `ME AI no respondio: ${secondError}`,
          },
          { status: 502 },
        )
      }
      const reply = payload?.choices?.[0]?.message?.content
      if (!reply) {
        return NextResponse.json({ ok: false, detail: "El Director no devolvió texto." }, { status: 502 })
      }
      return NextResponse.json({ ok: true, reply: String(reply), actions: [] })
    }

    const first = payload?.choices?.[0]?.message
    const toolCalls: any[] = Array.isArray(first?.tool_calls) ? first.tool_calls : []

    if (!toolCalls.length) {
      const reply = first?.content
      if (!reply) {
        return NextResponse.json({ ok: false, detail: "El Director no devolvió texto." }, { status: 502 })
      }
      return NextResponse.json({ ok: true, reply: String(reply), actions: [] })
    }

    const actions: DirectorAction[] = []
    const toolResults: any[] = []
    for (const call of toolCalls.slice(0, 8)) {
      let args: any = {}
      try {
        args = JSON.parse(call?.function?.arguments || "{}")
      } catch {
        args = {}
      }
      const action = validateToolCall(String(call?.function?.name || ""), args, project)
      if (action) {
        actions.push(action)
        toolResults.push({
          role: "tool",
          tool_call_id: call.id,
          content: `Acción registrada y aplicada en el panel del autor: ${summarizeAction(action)}.`,
        })
      } else {
        toolResults.push({
          role: "tool",
          tool_call_id: call.id,
          content: "Acción rechazada: datos inválidos o el clip/personaje no existe en el proyecto.",
        })
      }
    }

    if (!actions.length) {
      const reply = first?.content || "No pude aplicar ese cambio: revisa el número de clip o el nombre del personaje."
      return NextResponse.json({ ok: true, reply: String(reply), actions: [] })
    }

    // Segunda llamada: el Director confirma en palabras lo que ya ejecutó.
    let reply = ""
    try {
      const second = await callMeai(baseUrl, apiKey, model, [...convo, first, ...toolResults], false, 700, 12_000)
      reply = String(second?.choices?.[0]?.message?.content || "")
    } catch {
      reply = ""
    }
    if (!reply.trim()) {
      reply = "Listo. " + actions.map((a) => summarizeAction(a)).join(". ") + "."
    }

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
