/** Preguntas con opciones pinchables (specs/03). */
import { textOf, unresolved, type Option, type SpecTool, type ToolInput } from './tool';

const MIN_OPTIONS = 2;
const MAX_OPTIONS = 4;

function optionsOf(input: ToolInput): Option[] {
  const { opciones, recommended } = input;
  if (!Array.isArray(opciones)) return [];
  return opciones
    .map((texto: unknown, index) => ({
      texto: typeof texto === 'string' ? texto.trim() : '',
      recommended: recommended === index + 1
    }))
    .filter(({ texto }) => texto !== '');
}

export const askWithOptions: SpecTool = {
  def: {
    name: 'preguntar_con_opciones',
    description:
      'Formula una pregunta con 2-4 opciones pinchables (una puede ir marcada como recomendada) y deja que la persona responda también en texto libre. Al llamarla TU TURNO TERMINA: no continúes hasta que la persona responda.',
    parameters: {
      type: 'object',
      properties: {
        pregunta: { type: 'string', description: 'Enunciado de la pregunta' },
        opciones: {
          type: 'array',
          items: { type: 'string' },
          minItems: MIN_OPTIONS,
          maxItems: MAX_OPTIONS,
          description: 'Entre 2 y 4 opciones'
        },
        recommended: {
          type: 'number',
          description: 'Posición (desde 1) de la opción que recomiendas; opcional'
        }
      },
      required: ['pregunta', 'opciones']
    }
  },
  async run(input) {
    const pregunta = textOf(input, 'pregunta');
    const opciones = optionsOf(input);
    if (!pregunta || opciones.length < MIN_OPTIONS || opciones.length > MAX_OPTIONS) {
      return unresolved('La pregunta necesita un enunciado y entre 2 y 4 opciones.');
    }
    return {
      status: 'prepared',
      output: 'La persona está viendo la pregunta con sus opciones. Espera su respuesta.',
      person: { type: 'question', pregunta, opciones }
    };
  }
};
