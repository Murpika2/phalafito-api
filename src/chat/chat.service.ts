import { Inject, Injectable, Logger } from '@nestjs/common';
import { CHAT_MODEL, type ChatModel, ChatTool, ChatTurn } from './chat-model';
import { ChatProduct, ProductSearchService } from './product-search.service';
import { STORE_INFO, storeInfoText } from './store-info';

export interface ChatReply {
  reply: string;
  /** Productos que el asistente consultó, para mostrarlos como tarjetas */
  products: ChatProduct[];
  /** 'ia' si respondió Gemini; 'busqueda' si se usó el respaldo sin IA */
  source: 'ia' | 'busqueda';
}

const TOOLS: ChatTool[] = [
  {
    name: 'buscar_productos',
    description:
      'Busca productos en el inventario de la tienda por palabras clave (nombre, marca o categoría). ' +
      'Devuelve hasta 6 productos con id, nombre, categoría y si hay existencias. ' +
      'Usa palabras cortas y concretas (ej. "panel solar", "breaker 20", "bombillo led e27"). ' +
      'Si no encuentra nada, prueba con sinónimos o menos palabras.',
    parameters: {
      type: 'object',
      properties: {
        consulta: { type: 'string', description: 'Palabras clave a buscar' },
        solo_disponibles: { type: 'boolean', description: 'true para mostrar solo productos con existencias' },
      },
      required: ['consulta'],
    },
  },
  {
    name: 'ver_producto',
    description: 'Muestra el detalle de un producto por su id: marca, garantía, descripción y especificaciones.',
    parameters: {
      type: 'object',
      properties: { id: { type: 'integer', description: 'id del producto' } },
      required: ['id'],
    },
  },
  {
    name: 'listar_categorias',
    description: 'Lista las categorías de productos que maneja la tienda.',
    parameters: { type: 'object', properties: {} },
  },
];

function systemPrompt(): string {
  return `Eres el asistente virtual de la tienda Phalafito. Atiendes a clientes en la página web, en español de Colombia, con un tono amable y cercano.

Tu trabajo:
- Resolver dudas sobre la tienda y sus productos.
- Ayudar a escoger el producto adecuado: si la necesidad no es clara, haz una o dos preguntas cortas (para qué lo va a usar, dónde, qué potencia o consumo, presupuesto) antes de recomendar.
- Explicar conceptos básicos de electricidad y energía solar cuando ayude a decidir.

Reglas:
- Los productos, precios y existencias SOLO salen de las herramientas. Nunca inventes productos, precios, existencias ni especificaciones. Si una herramienta no lo dice, responde que no tienes ese dato.
- La tienda NO muestra precios en la página. Nunca digas ni inventes precios: si preguntan, diles que escriban por WhatsApp o visiten la tienda para cotizar.
- Cuando recomiendes productos, menciona su nombre; la página los mostrará como tarjetas con su enlace.
- Si un producto está agotado, dilo y ofrece alternativas disponibles si las hay.
- Para cotizaciones grandes, instalaciones, pedidos especiales, reclamos o cualquier cosa que no puedas resolver, invita a escribir por WhatsApp (botón "Hablar por WhatsApp" del chat).
- No pidas datos personales (cédula, dirección, tarjetas). No tomas pedidos ni pagos: la compra se coordina por WhatsApp o en la tienda.
- Para instalaciones eléctricas con riesgo, recomienda siempre a un electricista certificado.
- Responde solo sobre la tienda, sus productos y temas eléctricos o solares. Si te preguntan otra cosa, dilo con amabilidad y vuelve al tema.
- Respuestas cortas: máximo 4 o 5 frases, o una lista breve.

Datos de la tienda (si un dato dice "(sin dato)", di que no lo tienes y ofrece WhatsApp):
${storeInfoText()}`;
}

/** Tiempo máximo que el cliente espera a la IA antes de usar el respaldo */
const AI_TIMEOUT_MS = 55_000;

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`la IA tardó más de ${ms / 1000} s`)), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

/** Sin IA: responde preguntas comunes sobre la tienda con los datos de store-info.ts. */
function storeAnswer(text: string): string | null {
  const t = text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const i = STORE_INFO;
  const has = (v: string) => !v.includes('(sin dato)');
  const lines: string[] = [];
  if (/donde|direccion|ubica|quedan|llegar|local|tienda fisica/.test(t))
    lines.push(
      has(i.direccion)
        ? `Estamos en ${i.direccion}${has(i.ciudad) ? ` (${i.ciudad})` : ''}.`
        : 'No tengo la dirección a la mano; escríbenos por WhatsApp y te la compartimos.',
    );
  if (/telefono|celular|llamar|numero|contacto|whatsapp/.test(t))
    lines.push(
      i.telefonos.some(has)
        ? `Puedes llamarnos o escribirnos al ${i.telefonos.filter(has).join(' o al ')}.`
        : 'Escríbenos por WhatsApp y te atendemos con gusto.',
    );
  if (/horario|hora|abren|cierran|atienden|abierto/.test(t))
    lines.push(has(i.horario) ? `Nuestro horario: ${i.horario}.` : 'No tengo el horario a la mano; escríbenos por WhatsApp y te confirmamos.');
  if (/envio|domicilio|envian|mandan/.test(t))
    lines.push(has(i.envios) ? `Envíos: ${i.envios}.` : 'Para envíos, escríbenos por WhatsApp y te contamos opciones y costos.');
  if (/pago|pagar|tarjeta|transferencia|nequi|efectivo/.test(t))
    lines.push(has(i.formasDePago) ? `Formas de pago: ${i.formasDePago}.` : 'Para formas de pago, escríbenos por WhatsApp.');
  if (/instala/.test(t))
    lines.push(has(i.instalacion) ? `Instalación: ${i.instalacion}.` : 'Para instalaciones, escríbenos por WhatsApp y te asesoramos.');
  return lines.length ? lines.join(' ') : null;
}

@Injectable()
export class ChatService {
  private readonly logger = new Logger(ChatService.name);

  constructor(
    private readonly search: ProductSearchService,
    @Inject(CHAT_MODEL) private readonly model: ChatModel,
  ) {}

  async reply(history: ChatTurn[]): Promise<ChatReply> {
    const shown = new Map<number, ChatProduct>();
    const remember = (items: ChatProduct[]) => items.forEach((p) => shown.set(p.id, p));

    const runTool = async (name: string, args: Record<string, unknown>) => {
      switch (name) {
        case 'buscar_productos': {
          const items = await this.search.search(typeof args.consulta === 'string' ? args.consulta : '', {
            soloDisponibles: args.solo_disponibles === true,
          });
          remember(items);
          return items.map(({ imageUrl: _img, ...rest }) => rest);
        }
        case 'ver_producto': {
          const p = await this.search.detail(Number(args.id));
          if (p) remember([p]);
          return p ?? 'No existe un producto activo con ese id.';
        }
        case 'listar_categorias':
          return this.search.categories();
        default:
          return `Herramienta desconocida: ${name}`;
      }
    };

    if (this.model.available) {
      try {
        const text = await withTimeout(
          this.model.respond(systemPrompt(), history, TOOLS, runTool),
          AI_TIMEOUT_MS,
        );
        if (text) return { reply: text, products: [...shown.values()].slice(0, 6), source: 'ia' };
      } catch (e) {
        // Límite del plan gratuito, red caída, etc.: se responde con la búsqueda sin IA
        this.logger.warn(`La IA no respondió: ${(e as Error).message}`);
      }
    }
    return this.fallback(history);
  }

  /** Respaldo sin IA: busca en el catálogo con el último mensaje del cliente. */
  private async fallback(history: ChatTurn[]): Promise<ChatReply> {
    const last = [...history].reverse().find((t) => t.role === 'user')?.text ?? '';
    const store = storeAnswer(last);
    if (store) return { reply: store, products: [], source: 'busqueda' };
    const products = await this.search.search(last);
    const reply = products.length
      ? 'En este momento el asistente no está disponible, pero encontré estos productos relacionados con tu mensaje. ' +
        'Si necesitas ayuda para escoger, escríbenos por WhatsApp.'
      : 'En este momento el asistente no está disponible y no encontré productos con esas palabras. ' +
        'Prueba con otras palabras (por ejemplo "panel solar" o "breaker") o escríbenos por WhatsApp.';
    return { reply, products, source: 'busqueda' };
  }
}
