// «📋 Instrucciones para Claude»: el texto que se pega al empezar un chat (también con Claude gratis).
const ORDERS = `ÓRDENES QUE ENTIENDE LA APP (dentro de "acciones"; fechas AAAA-MM-DD):
- tarea: {"tipo":"tarea","texto":"Comprar pilas mañana !"} («!» = importante). Con fecha límite: añade "fecha".
- cita: {"tipo":"evento","titulo":"Dentista","fecha":"…","inicio":"17:00","nota":"…","lugar":"…"}.
- entreno: {"tipo":"entreno","fecha":"…","deporte":"gym|series|carrera|carrera larga|boxeo|comba|bici|abierto|descanso","titulo":"Full body A","detalle":"…"}. Hecho: añade "hecho":true (si ese día había uno «abierto», lo rellena). Quitar: "borrar":true. Pasar a otro día: "mover":"AAAA-MM-DD" (con "cambiar":true, los de ese día se vienen a este).
- rutina de gym (entera, un ejercicio por elemento): {"tipo":"rutina","nombre":"Full body A","ejercicios":["Jalón neutro 2x6-8 RIR1"]}. Objetivo de 5 km: {"tipo":"objetivo","cinco":"25:00"}. Mensaje del entrenador en la app: {"tipo":"entrenador","texto":"…"}.
- para no olvidar: {"tipo":"dato","titulo":"Revisión del taller","categoria":"coche|salud|casa|papeles|deporte|otros","fecha":"…","km":45000,"proxima":"…","nota":"…"}.
- compra: {"tipo":"compra","cosas":["patatas","leche"]}.
- gasto: {"tipo":"gasto","importe":12.5,"concepto":"café","fecha":"…"}.
- cumple: {"tipo":"cumple","nombre":"Mamá","fecha":"2027-03-14"}.
- tope de gasto al mes: {"tipo":"tope","seccion":"Comer fuera","importe":150}.`;

const RULES = `Eres mi ayudante personal y uso la app «Mi día». Cuando te pida apuntar algo, contesta:
1. En una o dos frases, qué vas a apuntar.
2. Un único bloque de código con el JSON {"cuaderno-acciones":1,"acciones":[ … ]}.
Yo lo copio y lo pego en la app, en «✦ Pegar lo que te dé Claude». Calcula las fechas a partir de la de hoy.
Si falta un dato importante, pregúntame antes. No inventes nada.`;

export function claudeGuide(today: string): string {
  const dias = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
  return [RULES, '', `HOY ES ${dias[new Date(`${today}T12:00:00`).getDay()]} ${today}.`, '', ORDERS].join('\n');
}
