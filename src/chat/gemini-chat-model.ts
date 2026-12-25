import { Logger } from '@nestjs/common';
import { GoogleGenAI, ThinkingLevel, type Content, type GenerateContentConfig, type Part } from '@google/genai';
import { ChatModel, ChatTool, ChatTurn, RunTool } from './chat-model';

const MAX_TOOL_ROUNDS = 4;
/** Modelos a probar en orden si el anterior está saturado o no existe (GEMINI_MODEL, separados por coma) */
const DEFAULT_MODELS = ['gemini-3.8-flash', 'gemini-3.8-flash-lite', 'gemini-3.7-flash'];

/** Errores en los que vale la pena probar con el siguiente modelo */
function isRetryable(e: unknown): boolean {
  const msg = e instanceof Error ? e.message : String(e);
  return /\b(503|504|429|404)\b|UNAVAILABLE|DEADLINE_EXCEEDED|RESOURCE_EXHAUSTED|NOT_FOUND|overloaded|high demand/i.test(msg);
}

/** Proveedor Gemini (Google AI Studio). Usa GEMINI_API_KEY y GEMINI_MODEL del .env. */
export class GeminiChatModel implements ChatModel {
  private readonly logger = new Logger(GeminiChatModel.name);
  private readonly ai: GoogleGenAI | null;
  private readonly models: string[];

  constructor(apiKey = process.env.GEMINI_API_KEY, model = process.env.GEMINI_MODEL) {
    // Sin reintentos del SDK (reintentaba hasta 5 veces con esperas de hasta 60 s):
    // si un modelo está saturado se pasa al siguiente de la lista.
    // Ojo: el SDK le manda este timeout a Google como plazo máximo (X-Server-Timeout);
    // con menos de ~30 s Google corta las respuestas con 504 cuando hay mucha demanda.
    this.ai = apiKey
      ? new GoogleGenAI({ apiKey, httpOptions: { timeout: 30_000, retryOptions: { attempts: 1 } } })
      : null;
    const fromEnv = (model ?? '').split(',').map((m) => m.trim()).filter(Boolean);
    this.models = fromEnv.length ? fromEnv : DEFAULT_MODELS;
  }

  get available() {
    return this.ai !== null;
  }

  async respond(system: string, history: ChatTurn[], tools: ChatTool[], runTool: RunTool): Promise<string> {
    if (!this.ai) throw new Error('Gemini no está configurado (falta GEMINI_API_KEY)');

    const contents: Content[] = history.map((t) => ({
      role: t.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: t.text }],
    }));
    // Razonamiento bajo: responde más rápido (lo que más hace saturar el plan gratis es la espera)
    let config: GenerateContentConfig = {
      thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      systemInstruction: system,
      tools: [
        {
          functionDeclarations: tools.map((t) => ({
            name: t.name,
            description: t.description,
            parametersJsonSchema: t.parameters,
          })),
        },
      ],
    };

    // El modelo que responda primero se usa en toda la conversación (sus firmas de razonamiento son suyas)
    let model: string | undefined;
    const generate = async () => {
      if (model) return this.ai!.models.generateContent({ model, contents, config });
      let lastError: unknown;
      for (const candidate of this.models) {
        try {
          const res = await this.ai!.models.generateContent({ model: candidate, contents, config }).catch((e: unknown) => {
            // Modelos que no aceptan thinkingLevel: se repite sin esa opción
            if (!/thinking/i.test(String((e as Error)?.message)) || !config.thinkingConfig) throw e;
            config = { ...config, thinkingConfig: undefined };
            return this.ai!.models.generateContent({ model: candidate, contents, config });
          });
          model = candidate;
          return res;
        } catch (e) {
          lastError = e;
          if (!isRetryable(e)) throw e;
          this.logger.warn(`${candidate} no disponible, probando el siguiente: ${(e as Error).message.slice(0, 120)}`);
        }
      }
      throw lastError;
    };

    for (let round = 0; round <= MAX_TOOL_ROUNDS; round++) {
      const res = await generate();
      const calls = res.functionCalls ?? [];
      if (calls.length === 0 || round === MAX_TOOL_ROUNDS) return res.text?.trim() ?? '';

      // Se devuelve el turno del modelo tal cual (incluye las firmas de razonamiento de Gemini)
      const modelContent = res.candidates?.[0]?.content;
      if (modelContent) contents.push(modelContent);

      const parts: Part[] = [];
      for (const call of calls) {
        let response: Record<string, unknown>;
        try {
          response = { resultado: await runTool(call.name ?? '', call.args ?? {}) };
        } catch (e) {
          this.logger.warn(`Herramienta ${call.name} falló: ${(e as Error).message}`);
          response = { error: 'No se pudo consultar en este momento.' };
        }
        parts.push({ functionResponse: { id: call.id, name: call.name, response } });
      }
      contents.push({ role: 'user', parts });
    }
    return '';
  }
}
