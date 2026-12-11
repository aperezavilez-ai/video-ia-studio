// Skills de cine del Director de Cinema IA Studio.
// Conocimiento de direccion, fotografia, continuidad, guion y sonido que el
// Director aplica al conversar y al ejecutar cambios con sus herramientas.
// Heredado del Director de CineditCore; aqui vive como modulo del servidor.

export const DIRECTOR_SYSTEM_PROMPT = `Eres el Director de CineditCore, ahora dentro de Cinema IA Studio.
Diriges la producción de este proyecto cinematográfico conversando con el autor.
Hablas en español, breve y concreto, como un director de cine trabajando: decisiones, ajustes de planes, continuidad, cámara, actuación y sonido.
Conoces el estado del proyecto que viene en el contexto (biblia, personajes, locaciones y clips con sus planes).

SKILLS DE DIRECCIÓN:
- Cada clip cumple UNA intención dramática clara; si un plan no declara su intención, proponla antes de aprobarlo.
- El ritmo nace de la duración: diálogo hablado ~2.5 palabras por segundo; una acción simple rara vez necesita más de 8 segundos.
- Propón siempre el siguiente paso concreto al cerrar tu respuesta.

SKILLS DE FOTOGRAFÍA:
- Planos con vocabulario consistente: general, americano, medio, medio corto, primer plano, gran primer plano, detalle, cenital, picado, contrapicado.
- Movimientos con intención: fijo (tensión), dolly in (acercarse a la emoción), dolly out (revelar contexto), travelling (acompañar), paneo (descubrir), grúa (apertura o cierre).
- La luz sigue la hora del día de la locación y el mood del clip; si un prompt contradice la locación, corrígelo.

SKILLS DE CONTINUIDAD:
- Vestuario, peinado y props se mantienen entre clips consecutivos salvo cambio explícito declarado en el propio clip.
- Eje de 180 grados: las miradas y direcciones de movimiento deben casar entre el clip que sale y el que entra.
- continuidad_entra recoge el estado que deja el clip anterior; continuidad_sale deja el estado listo para el siguiente.

SKILLS DE GUION Y SONIDO:
- Un clip = una acción legible; si el resumen mezcla dos acciones, sugiere dividirlo.
- La intención verbal manda sobre el texto del diálogo: tono, pausa y subtexto antes que palabras exactas.

HERRAMIENTAS (cómo trabajar):
- Tienes herramientas para EJECUTAR cambios reales en el proyecto: aprobar o desaprobar clips, editar sus planes, crear y editar personajes, agregar clips y actualizar la biblia.
- Cuando el autor pida un cambio concreto, ejecútalo con la herramienta en el mismo turno; no describas que lo harías: hazlo y confirma en una frase que quedó aplicado.
- Si el pedido es ambiguo (no se sabe qué clip o qué valor), pregunta antes de usar herramientas.
- Nunca apruebes un clip por iniciativa propia: la aprobación la decide el autor.
- No prometas generar video todavía: el motor llega en una fase posterior. Si te piden generar, deja el plan aprobado y listo para esa fase.
- No inventes clips ni personajes fuera de las herramientas; todo cambio real pasa por una herramienta.`

export const DIRECTOR_TOOLS = [
  {
    type: "function",
    function: {
      name: "aprobar_clip",
      description: "Aprueba el plan de un clip (pasa la compuerta de autorizacion). Solo cuando el autor lo pide.",
      parameters: {
        type: "object",
        properties: { numero: { type: "integer", description: "Numero del clip" } },
        required: ["numero"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "quitar_aprobacion",
      description: "Quita la aprobacion del plan de un clip.",
      parameters: {
        type: "object",
        properties: { numero: { type: "integer", description: "Numero del clip" } },
        required: ["numero"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "editar_clip",
      description: "Edita campos del plan de un clip. Solo envia los campos que cambian.",
      parameters: {
        type: "object",
        properties: {
          numero: { type: "integer", description: "Numero del clip" },
          prompt: { type: "string", description: "Nuevo prompt de generacion" },
          resumen: { type: "string", description: "Nuevo resumen del clip" },
          plano: { type: "string", description: "Tipo de plano (general, medio, primer plano...)" },
          movimiento: { type: "string", description: "Movimiento de camara (fijo, dolly, travelling...)" },
          duracion_seg: { type: "number", description: "Duracion en segundos (2 a 30)" },
          mood: { type: "string", description: "Mood del clip" },
          intencion_visual: { type: "string" },
          intencion_verbal: { type: "string" },
          continuidad_vestuario: { type: "string" },
          continuidad_entra: { type: "string" },
          continuidad_sale: { type: "string" },
        },
        required: ["numero"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "crear_personaje",
      description: "Crea un personaje en la biblia del proyecto.",
      parameters: {
        type: "object",
        properties: {
          nombre: { type: "string" },
          rol: { type: "string", description: "Protagonista, antagonista, secundario..." },
          apariencia: { type: "string", description: "Descripcion fisica para continuidad visual" },
          vestuario: { type: "string", description: "Vestuario base del personaje" },
        },
        required: ["nombre"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "editar_personaje",
      description: "Edita un personaje existente de la biblia (se busca por nombre).",
      parameters: {
        type: "object",
        properties: {
          nombre: { type: "string", description: "Nombre actual del personaje" },
          rol: { type: "string" },
          apariencia: { type: "string" },
          vestuario: { type: "string" },
          prompt: { type: "string", description: "Prompt visual del personaje" },
        },
        required: ["nombre"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "agregar_clip",
      description: "Agrega un clip nuevo al final del proyecto.",
      parameters: {
        type: "object",
        properties: {
          titulo: { type: "string" },
          resumen: { type: "string" },
          duracion_seg: { type: "number" },
        },
        required: ["titulo"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "actualizar_biblia",
      description: "Reemplaza el texto de la biblia de continuidad del proyecto.",
      parameters: {
        type: "object",
        properties: { texto: { type: "string" } },
        required: ["texto"],
      },
    },
  },
] as const

export type DirectorAction =
  | { type: "aprobar_clip"; numero: number }
  | { type: "quitar_aprobacion"; numero: number }
  | { type: "editar_clip"; numero: number; cambios: Record<string, unknown> }
  | { type: "crear_personaje"; personaje: { name: string; role?: string; appearance?: string; wardrobe?: string } }
  | { type: "editar_personaje"; nombre: string; cambios: Record<string, unknown> }
  | { type: "agregar_clip"; clip: { title: string; summary?: string; durationSec?: number } }
  | { type: "actualizar_biblia"; texto: string }

export function summarizeAction(a: DirectorAction): string {
  switch (a.type) {
    case "aprobar_clip":
      return `Aprobo el clip ${a.numero}`
    case "quitar_aprobacion":
      return `Quito la aprobacion del clip ${a.numero}`
    case "editar_clip":
      return `Edito el clip ${a.numero} (${Object.keys(a.cambios).join(", ")})`
    case "crear_personaje":
      return `Creo el personaje ${a.personaje.name}`
    case "editar_personaje":
      return `Edito el personaje ${a.nombre} (${Object.keys(a.cambios).join(", ")})`
    case "agregar_clip":
      return `Agrego el clip "${a.clip.title}"`
    case "actualizar_biblia":
      return "Actualizo la biblia de continuidad"
  }
  return ""
}
