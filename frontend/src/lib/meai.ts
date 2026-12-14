// Cliente ME AI con CADENA DE RESPALDO entre modelos.
//
// Causa raiz que corrige: el Director y el analizador dependian de UN solo
// modelo (deepseek-v4-pro, un modelo de razonamiento lento) servido por una
// llave que solo cubre ese modelo. Cuando el proveedor lo degrada (latencias
// de 15-120 s, respuestas vacias, 502), TODO el estudio se cae con el.
// Con la cadena, cada llamada recorre los modelos en orden y se queda con la
// primera respuesta util: el clima de un modelo ya no tumba el producto.
//
// La cadena se puede fijar por variable de entorno con una lista separada por
// comas (MEAI_CHAT_MODELS / MEAI_ANALYZE_MODELS); un solo valor tambien vale.

export function meaiBaseUrl(): string {
  return (process.env.MEAI_BASE_URL || "https://api.meai.cloud/v1").replace(/\/$/, "")
}

export function meaiApiKey(): string {
  return process.env.MEAI_API_KEY || ""
}

// Roster REAL de ME AI de Luis (correccion suya del 2026-12-12): solo hay
// 3 modelos dados de alta -- claude-sonnet-4.6, glm-5.2 y deepseek-v4-pro.
// claude-haiku-4.5 NO esta activo en su cuenta: aparecia en el catalogo de
// la consola pero su llave lo rechaza con 403, y un eslabon muerto en la
// cadena solo gasta tiempo. glm-5.2 va primero: es el mas rapido y estable
// del dia; sonnet respalda con calidad; deepseek cierra.
const DEFAULT_CHAINS: Record<string, string[]> = {
  chat: ["glm-5.2", "claude-sonnet-4.6", "deepseek-v4-pro"],
  analyze: ["glm-5.2", "claude-sonnet-4.6", "deepseek-v4-pro"],
}

export function modelChain(purpose: "chat" | "analyze"): string[] {
  // Solo las variables de CADENA (en plural) mandan. Las viejas de un solo
  // modelo (MEAI_CHAT_MODEL / MEAI_ANALYZE_MODEL, de la era de un modelo)
  // quedan inertes a proposito: una de ellas, olvidada en Vercel con el
  // modelo degradado, colapsaba la cadena a ese unico modelo y el respaldo
  // nunca corria. Eso paso en produccion el 2026-12-12.
  const env =
    purpose === "chat" ? process.env.MEAI_CHAT_MODELS : process.env.MEAI_ANALYZE_MODELS
  if (env) {
    const list = env.split(",").map((m) => m.trim()).filter(Boolean)
    if (list.length) return list
  }
  return DEFAULT_CHAINS[purpose]
}

export type MeaiResult = {
  payload: any
  model: string
  failures: string[]
}

// Recorre la cadena hasta obtener una respuesta con contenido visible.
// budgetMs es el presupuesto TOTAL: cada intento recibe lo que quede.
export async function callMeaiChain(opts: {
  purpose: "chat" | "analyze"
  messages: unknown[]
  temperature?: number
  maxTokens?: number
  budgetMs: number
  attemptMs?: number
}): Promise<MeaiResult> {
  const baseUrl = meaiBaseUrl()
  const apiKey = meaiApiKey()
  const chain = modelChain(opts.purpose)
  const failures: string[] = []
  const startedAt = Date.now()
  const perAttempt = opts.attemptMs ?? 20_000
  // El PRIMER modelo de la cadena recibe una ventana mayor (35 s): es el
  // rapido del roster y en dias lentos del proveedor responde entre 20 y
  // 35 s -- con 20 s planos moria a mitad de respuesta y la cadena quemaba
  // el presupuesto en los respaldos (visto en produccion el 2026-12-14:
  // los 3 modelos "sin respuesta en el intento" desde el panel mientras
  // una sonda con ventana efectiva mayor entraba en 20 s). Los respaldos
  // conservan la ventana corta: si el primero no entro en 35 s, lo util es
  // probar suerte rapido con los demas, no esperarlos igual.

  for (let idx = 0; idx < chain.length; idx++) {
    const model = chain[idx]
    const remaining = opts.budgetMs - (Date.now() - startedAt)
    if (remaining < 4_000) break
    const controller = new AbortController()
    const cap = idx === 0 ? Math.max(perAttempt, 35_000) : perAttempt
    const timer = setTimeout(() => controller.abort(), Math.min(cap, remaining))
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
          temperature: opts.temperature ?? 0.4,
          ...(opts.maxTokens ? { max_tokens: opts.maxTokens } : {}),
          messages: opts.messages,
        }),
      })
      const detail = await response.text()
      if (!response.ok) {
        failures.push(`${model}: HTTP ${response.status}`)
        continue
      }
      const payload = JSON.parse(detail)
      const content = payload?.choices?.[0]?.message?.content
      if (typeof content === "string" && content.trim()) {
        return { payload, model, failures }
      }
      failures.push(`${model}: respuesta vacia`)
    } catch (e) {
      failures.push(
        `${model}: ${e instanceof Error && e.message.includes("abort") ? "sin respuesta en el intento" : "error de red"}`,
      )
    } finally {
      clearTimeout(timer)
    }
  }
  throw new Error(`ME AI no entrego respuesta util (${failures.join("; ") || "sin intentos"})`)
}
