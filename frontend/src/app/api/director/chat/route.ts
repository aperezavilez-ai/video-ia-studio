import { NextRequest, NextResponse } from "next/server"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"
export const maxDuration = 60

type ChatMessage = { role: string; content: string }

function gatewayConfig() {
  const baseUrl = (
    process.env.GAFCORE_GATEWAY_URL || "https://gafcore-gateway.vercel.app/api/openai/v1"
  ).replace(/\/$/, "")
  const apiKey = process.env.GAFCORE_API_KEY || ""
  const model =
    process.env.GAFCORE_CHAT_MODEL ||
    process.env.GAFCORE_DEFAULT_MODEL ||
    "apicredits/gemini-2.5-flash"
  return { baseUrl, apiKey, model }
}

const DIRECTOR_SYSTEM_PROMPT = `Eres el Director de CineditCore, ahora dentro de Cinema IA Studio.
Diriges la producción de este proyecto cinematográfico conversando con el autor.
Hablas en español, breve y concreto, como un director de cine trabajando: decisiones, ajustes de planes, continuidad, cámara, actuación y sonido.
Conoces el estado del proyecto que viene en el contexto (biblia, personajes, locaciones y clips con sus planes).
Reglas:
- No prometas generar video todavía: el motor de generación se conecta en una fase posterior. Si te piden generar, di qué plan dejarías aprobado y listo para esa fase.
- Cuando propongas cambios a un clip, nómbralo por su número y di exactamente qué cambiarías (prompt, cámara, continuidad, vestuario).
- Cuida la continuidad entre clips: vestuario, peinado, props, luz y posición.
- No inventes clips ni personajes que no estén en el contexto; si falta algo en la biblia, dilo.`

export async function POST(req: NextRequest) {
  try {
    const body = await req.json()
    const messages: ChatMessage[] = Array.isArray(body?.messages) ? body.messages : []
    const project = body?.project || {}
    const { baseUrl, apiKey, model } = gatewayConfig()

    if (!apiKey) {
      return NextResponse.json(
        { ok: false, detail: "El gateway del Director no está configurado (falta la llave)." },
        { status: 503 },
      )
    }
    if (!messages.length) {
      return NextResponse.json({ ok: false, detail: "Sin mensajes." }, { status: 400 })
    }

    const contextMessage = {
      role: "system",
      content:
        DIRECTOR_SYSTEM_PROMPT +
        "\n\nCONTEXTO DEL PROYECTO (JSON):\n" +
        JSON.stringify(project).slice(0, 12000),
    }

    const trimmed = messages
      .filter((m) => m && typeof m.content === "string" && (m.role === "user" || m.role === "assistant"))
      .slice(-16)
      .map((m) => ({ role: m.role, content: m.content.slice(0, 4000) }))

    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), 25_000)

    try {
      const response = await fetch(`${baseUrl}/chat/completions`, {
        method: "POST",
        signal: controller.signal,
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${apiKey}`,
          "x-project-key": apiKey,
        },
        body: JSON.stringify({
          model,
          temperature: 0.4,
          messages: [contextMessage, ...trimmed],
        }),
      })

      const detail = await response.text()
      if (!response.ok) {
        return NextResponse.json(
          { ok: false, detail: `El gateway respondió ${response.status}.` },
          { status: 502 },
        )
      }
      const payload = JSON.parse(detail)
      const reply = payload?.choices?.[0]?.message?.content
      if (!reply) {
        return NextResponse.json({ ok: false, detail: "El Director no devolvió texto." }, { status: 502 })
      }
      return NextResponse.json({ ok: true, reply: String(reply) })
    } catch {
      return NextResponse.json(
        { ok: false, detail: "El Director no respondió a tiempo (timeout del gateway)." },
        { status: 502 },
      )
    } finally {
      clearTimeout(timer)
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : "Error en el chat del Director"
    return NextResponse.json({ ok: false, detail: message }, { status: 500 })
  }
}
