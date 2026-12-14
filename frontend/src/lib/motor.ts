// Motor MiniMax-H3 ref2va (Fase 5) — cliente del ComfyUI de Luis.
// El grafo es la plantilla oficial R2V de Comfy-Org (video_minimax_h3_r2v)
// transcrita a formato API: UNET ref2va pruned int8 + Qwen3VL nvfp4 +
// VAE de video int8 y de audio fp32, MiniMaxH3ReferenceToVideo con las
// referencias por <Picture N>, BasicGuider + res_multistep + scheduler
// simple 20 pasos, decodificacion conjunta de video y audio y CreateVideo
// a 24 fps. Sin LoRA turbo (el interruptor oficial viene apagado).
// La direccion del servidor vive en MOTOR_BASE_URL (el tunel de la 5090);
// sin esa variable, los trabajos se quedan en la cola, sin tocar la red.

export function motorBaseUrl(): string {
  return (process.env.MOTOR_BASE_URL || "").replace(/\/$/, "")
}

// Rejilla de duracion entrenada del H3: frames = 5 + 17k (124..362),
// a 24 fps. Misma expresion que el nodo matematico de la plantilla.
export function framesForSeconds(seconds: number): number {
  const sec = Math.min(15, Math.max(5, Number(seconds) || 6))
  const base = Math.max(5, Math.round(sec * 24))
  const add = (((5 - (base % 17)) % 17) + 17) % 17
  return Math.min(362, base + add)
}

// El prompt del motor: primero la identidad por referencias, en el orden
// exacto en que se conectan (<Picture 1> es la primera foto subida), y
// despues el guion de produccion del clip tal como quedo aprobado.
export function buildMotorPrompt(payload: any): string {
  const refs: any[] = Array.isArray(payload?.references) ? payload.references : []
  const lines: string[] = []
  refs.forEach((r, i) => {
    lines.push(
      `<Picture ${i + 1}>: reference portrait of ${r.name}. Keep this exact face, hair and wardrobe identity.`,
    )
  })
  if (payload?.prompt) lines.push(String(payload.prompt))
  return lines.join("\n")
}

type Graph = Record<string, { class_type: string; inputs: Record<string, any> }>

// Arma el grafo API. refImageNames: nombres ya subidos al ComfyUI, en orden.
export function buildH3Graph(payload: any, refImageNames: string[]): Graph {
  const graph: Graph = {
    "127": {
      class_type: "UNETLoader",
      inputs: {
        unet_name: "minimax_h3_ref2va_pruned_int8_convrot.safetensors",
        weight_dtype: "default",
      },
    },
    "128": {
      class_type: "CLIPLoader",
      inputs: {
        clip_name: "qwen3vl_32b_minimax_h3_nvfp4_awq.safetensors",
        type: "minimax",
        device: "default",
      },
    },
    "119": {
      class_type: "VAELoader",
      inputs: { vae_name: "minimax_h3_video_vae_int8_convrot.safetensors" },
    },
    "120": {
      class_type: "VAELoader",
      inputs: { vae_name: "minimax_h3_audio_vae_fp32.safetensors" },
    },
    "136": {
      class_type: "MiniMaxH3ReferenceToVideo",
      inputs: {
        clip: ["128", 0],
        vae: ["119", 0],
        audio_vae: ["120", 0],
        prompt: buildMotorPrompt(payload),
        width: 1344,
        height: 768,
        length: framesForSeconds(payload?.duration_sec),
        ref_image_size: "match",
      },
    },
    "126": {
      class_type: "BasicGuider",
      inputs: { model: ["127", 0], conditioning: ["136", 0] },
    },
    "123": { class_type: "KSamplerSelect", inputs: { sampler_name: "res_multistep" } },
    "124": {
      class_type: "BasicScheduler",
      inputs: { model: ["127", 0], scheduler: "simple", steps: 20, denoise: 1 },
    },
    "129": {
      class_type: "RandomNoise",
      inputs: { noise_seed: Math.floor(Math.random() * 1_000_000_000_000) },
    },
    "125": {
      class_type: "SamplerCustomAdvanced",
      inputs: {
        noise: ["129", 0],
        guider: ["126", 0],
        sampler: ["123", 0],
        sigmas: ["124", 0],
        latent_image: ["136", 1],
      },
    },
    "122": { class_type: "VAEDecode", inputs: { samples: ["125", 0], vae: ["119", 0] } },
    "121": { class_type: "VAEDecodeAudio", inputs: { samples: ["125", 0], vae: ["120", 0] } },
    "130": {
      class_type: "CreateVideo",
      inputs: { images: ["122", 0], audio: ["121", 0], fps: 24, bit_depth: 8 },
    },
    "92": {
      class_type: "SaveVideo",
      inputs: {
        video: ["130", 0],
        filename_prefix: "video/MiniMax_H3",
        format: "auto",
        codec: "auto",
      },
    },
  }
  // Referencias: un LoadImage por foto, conectado a ref_images.ref_image_N.
  // Sin fotos, el nodo va solo con el prompt (la plantilla trae huecos de
  // mas; aqui solo existen los que se usan).
  refImageNames.forEach((name, i) => {
    const id = String(201 + i)
    graph[id] = { class_type: "LoadImage", inputs: { image: name } }
    graph["136"].inputs[`ref_images.ref_image_${i}`] = [id, 0]
  })
  return graph
}

async function motorFetch(path: string, init?: RequestInit): Promise<Response> {
  const base = motorBaseUrl()
  if (!base) throw new Error("MOTOR_BASE_URL no esta configurada en el servidor")
  return fetch(`${base}${path}`, init)
}

// Sube una imagen al ComfyUI y devuelve su nombre interno.
export async function motorUploadImage(bytes: Uint8Array, filename: string): Promise<string> {
  const form = new FormData()
  form.append("image", new Blob([bytes as unknown as BlobPart]), filename)
  const res = await motorFetch("/upload/image", { method: "POST", body: form })
  if (!res.ok) throw new Error(`El motor respondio ${res.status} al subir una referencia`)
  const data = await res.json().catch(() => ({}))
  if (!data?.name) throw new Error("El motor no devolvio el nombre de la referencia subida")
  return String(data.name)
}

export async function motorSubmit(graph: Graph): Promise<string> {
  const res = await motorFetch("/prompt", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ prompt: graph }),
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok || !data?.prompt_id) {
    const detail = data?.error?.message || data?.node_errors ? JSON.stringify(data).slice(0, 300) : ""
    throw new Error(`El motor rechazo el trabajo (HTTP ${res.status}) ${detail}`)
  }
  return String(data.prompt_id)
}

export type MotorPoll =
  | { state: "running" }
  | { state: "done"; file: { filename: string; subfolder: string; type: string } }
  | { state: "error"; detail: string }

export async function motorPoll(promptId: string): Promise<MotorPoll> {
  const res = await motorFetch(`/history/${encodeURIComponent(promptId)}`)
  if (!res.ok) throw new Error(`El motor respondio ${res.status} al consultar el trabajo`)
  const data = await res.json().catch(() => ({}))
  const entry = data?.[promptId]
  if (!entry) return { state: "running" }
  const status = entry.status || {}
  if (status.status_str === "error") {
    return { state: "error", detail: JSON.stringify(status.messages || status).slice(0, 300) }
  }
  if (!status.completed) return { state: "running" }
  // El video puede salir bajo images/gifs/videos segun la version de
  // ComfyUI: se busca el primer archivo de video en cualquier salida.
  const outputs = entry.outputs || {}
  for (const nodeId of Object.keys(outputs)) {
    const out = outputs[nodeId] || {}
    for (const key of ["images", "gifs", "videos"]) {
      const items = Array.isArray(out[key]) ? out[key] : []
      for (const it of items) {
        if (it?.filename && /\.(mp4|webm|mov)$/i.test(String(it.filename))) {
          return {
            state: "done",
            file: {
              filename: String(it.filename),
              subfolder: String(it.subfolder || ""),
              type: String(it.type || "output"),
            },
          }
        }
      }
    }
  }
  return { state: "error", detail: "El trabajo termino sin archivo de video en las salidas" }
}

export async function motorDownload(file: {
  filename: string
  subfolder: string
  type: string
}): Promise<Uint8Array> {
  const q = new URLSearchParams({
    filename: file.filename,
    subfolder: file.subfolder,
    type: file.type,
  })
  const res = await motorFetch(`/view?${q.toString()}`)
  if (!res.ok) throw new Error(`El motor respondio ${res.status} al descargar el video`)
  return new Uint8Array(await res.arrayBuffer())
}
