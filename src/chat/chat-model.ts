/**
 * Contrato que cumple cualquier proveedor de IA del chat (hoy Gemini).
 * Para cambiar de proveedor basta con otra clase que implemente ChatModel
 * y registrarla en chat.module.ts.
 */
export interface ChatTurn {
  role: 'user' | 'assistant';
  text: string;
}

export interface ChatTool {
  name: string;
  description: string;
  /** JSON Schema de los argumentos */
  parameters: Record<string, unknown>;
}

export type RunTool = (name: string, args: Record<string, unknown>) => Promise<unknown>;

export interface ChatModel {
  /** false si falta la clave o el proveedor no está configurado */
  readonly available: boolean;
  /** Devuelve el texto final; ejecuta las herramientas que la IA pida con runTool. */
  respond(system: string, history: ChatTurn[], tools: ChatTool[], runTool: RunTool): Promise<string>;
}

export const CHAT_MODEL = Symbol('CHAT_MODEL');
