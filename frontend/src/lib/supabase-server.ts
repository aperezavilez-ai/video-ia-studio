// Acceso de SERVIDOR a Supabase GafCore (esquema video_ia_studio) via PostgREST.
// La llave de servicio vive solo en el servidor (variable SUPABASE_SERVICE_ROLE_KEY).
// El navegador nunca habla con la base: pasa por las rutas /api/projects.

const SCHEMA = "video_ia_studio"

export function supabaseConfig() {
  const url = (process.env.SUPABASE_URL || "https://supabase.gafcore.com").replace(/\/$/, "")
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || ""
  return { url, key, configured: Boolean(key) }
}

export class SupabaseError extends Error {
  status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

export async function sb(path: string, init?: RequestInit & { prefer?: string }): Promise<any> {
  const { url, key, configured } = supabaseConfig()
  if (!configured) {
    throw new SupabaseError(503, "Supabase no configurado en el servidor (falta SUPABASE_SERVICE_ROLE_KEY)")
  }
  const isWrite = Boolean(init?.method && init.method !== "GET")
  const headers: Record<string, string> = {
    apikey: key,
    Authorization: `Bearer ${key}`,
    ...(isWrite
      ? { "Content-Profile": SCHEMA, "Content-Type": "application/json" }
      : { "Accept-Profile": SCHEMA }),
    ...(init?.prefer ? { Prefer: init.prefer } : {}),
  }
  const res = await fetch(`${url}/rest/v1/${path}`, { ...init, headers, cache: "no-store" })
  const text = await res.text()
  if (!res.ok) {
    throw new SupabaseError(res.status, `Supabase respondió ${res.status}: ${text.slice(0, 240)}`)
  }
  if (!text) return null
  try {
    return JSON.parse(text)
  } catch {
    return null
  }
}

export const enc = (v: string) => encodeURIComponent(v)

// --- Supabase Storage: referencias de personajes y videos producidos. ---
// Sube el SERVIDOR con la llave de servicio; el bucket se crea si no existe
// y es de lectura publica (el motor necesita poder leer las referencias).

export async function storageUpload(
  bucket: string,
  path: string,
  body: Uint8Array,
  contentType: string,
): Promise<string> {
  const { url, key, configured } = supabaseConfig()
  if (!configured) {
    throw new SupabaseError(503, "Supabase no configurado en el servidor (falta SUPABASE_SERVICE_ROLE_KEY)")
  }
  // Crear el bucket si falta; si ya existe, la API responde error y seguimos.
  await fetch(`${url}/storage/v1/bucket`, {
    method: "POST",
    headers: { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({ id: bucket, name: bucket, public: true }),
  }).catch(() => null)
  const res = await fetch(`${url}/storage/v1/object/${bucket}/${path}`, {
    method: "POST",
    headers: {
      apikey: key,
      Authorization: `Bearer ${key}`,
      "Content-Type": contentType,
      "x-upsert": "true",
    },
    body: body as unknown as BodyInit,
  })
  if (!res.ok) {
    const t = await res.text().catch(() => "")
    throw new SupabaseError(res.status, `Storage respondio ${res.status}: ${t.slice(0, 200)}`)
  }
  return `${url}/storage/v1/object/public/${bucket}/${path}`
}
