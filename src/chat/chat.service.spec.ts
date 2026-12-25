import { jest } from '@jest/globals';
import { ChatService } from './chat.service';
import type { ChatModel, ChatTool, ChatTurn, RunTool } from './chat-model';
import { palabrasClave, type ChatProduct, type ProductSearchService } from './product-search.service';
import { GeminiChatModel } from './gemini-chat-model';

const panel: ChatProduct = {
  id: 7,
  nombre: 'Panel solar 100W',
  categoria: 'Energía solar',
  disponible: true,
  imageUrl: '/uploads/panel.jpg',
};

function fakeSearch() {
  return {
    search: jest.fn(async () => [panel]),
    detail: jest.fn(async () => null),
    categories: jest.fn(async () => ['Energía solar']),
  };
}

describe('palabrasClave', () => {
  it('quita tildes, palabras vacías y plurales', () => {
    expect(palabrasClave('¿Tienen paneles solares de 100W?')).toEqual(['panel', 'solar', '100w']);
    expect(palabrasClave('lámpara para el patio')).toEqual(['lampara', 'patio']);
  });
});

describe('ChatService', () => {
  const history: ChatTurn[] = [{ role: 'user', text: 'Necesito un panel solar' }];

  it('usa la IA, ejecuta la búsqueda y devuelve los productos consultados', async () => {
    const search = fakeSearch();
    let toolResult: unknown;
    const model: ChatModel = {
      available: true,
      respond: async (_s: string, _h: ChatTurn[], tools: ChatTool[], run: RunTool) => {
        expect(tools.map((t) => t.name)).toContain('buscar_productos');
        toolResult = await run('buscar_productos', { consulta: 'panel solar' });
        return 'Te recomiendo el Panel solar 100W por $ 350.000.';
      },
    };
    const service = new ChatService(search as unknown as ProductSearchService, model);
    const res = await service.reply(history);

    expect(res.source).toBe('ia');
    expect(res.products).toEqual([panel]);
    expect(res.reply).toContain('Panel solar 100W');
    // A la IA no se le envía la URL de la imagen
    expect(toolResult).toEqual([{ id: 7, nombre: 'Panel solar 100W', categoria: 'Energía solar', disponible: true }]);
  });

  it('si la IA falla (por ejemplo, límite del plan gratis) responde con la búsqueda sin IA', async () => {
    const search = fakeSearch();
    const model: ChatModel = {
      available: true,
      respond: async () => {
        throw new Error('429 RESOURCE_EXHAUSTED');
      },
    };
    const res = await new ChatService(search as unknown as ProductSearchService, model).reply(history);
    expect(res.source).toBe('busqueda');
    expect(res.products).toEqual([panel]);
    expect(search.search).toHaveBeenCalledWith('Necesito un panel solar');
  });

  it('si Gemini se queda colgado, a los 55 s responde con el respaldo', async () => {
    jest.useFakeTimers();
    try {
      const search = fakeSearch();
      const model: ChatModel = { available: true, respond: () => new Promise<string>(() => {}) };
      const pending = new ChatService(search as unknown as ProductSearchService, model).reply(history);
      await jest.advanceTimersByTimeAsync(55_001);
      const res = await pending;
      expect(res.source).toBe('busqueda');
      expect(res.products).toEqual([panel]);
    } finally {
      jest.useRealTimers();
    }
  });

  it('sin IA responde la dirección con los datos de la tienda', async () => {
    const search = fakeSearch();
    const model: ChatModel = { available: false, respond: jest.fn(async () => '') };
    const res = await new ChatService(search as unknown as ProductSearchService, model).reply([
      { role: 'user', text: '¿Dónde quedan?' },
    ]);
    expect(res.reply).not.toContain('(sin dato)');
    expect(res.reply.length).toBeGreaterThan(10);
    expect(res.products).toEqual([]);
    expect(search.search).not.toHaveBeenCalled();
  });

  it('sin clave de Gemini usa el respaldo directamente', async () => {
    const search = fakeSearch();
    const model: ChatModel = { available: false, respond: jest.fn(async () => '') };
    const res = await new ChatService(search as unknown as ProductSearchService, model).reply(history);
    expect(res.source).toBe('busqueda');
    expect(model.respond).not.toHaveBeenCalled();
  });
});

describe('GeminiChatModel', () => {
  it('ejecuta las funciones que pide Gemini y devuelve el texto final', async () => {
    const model = new GeminiChatModel('clave-de-prueba', 'modelo-de-prueba');
    const generateContent = jest
      .fn<(req: { contents: unknown[] }) => Promise<unknown>>()
      .mockResolvedValueOnce({
        functionCalls: [{ id: 'c1', name: 'buscar_productos', args: { consulta: 'panel' } }],
        candidates: [{ content: { role: 'model', parts: [{ functionCall: { name: 'buscar_productos' }, thoughtSignature: 'abc' }] } }],
      })
      .mockResolvedValueOnce({ functionCalls: undefined, text: ' Listo. ' });
    (model as unknown as { ai: unknown }).ai = { models: { generateContent } };

    const run = jest.fn<RunTool>(async () => ['resultado']);
    const text = await model.respond('sistema', [{ role: 'user', text: 'hola' }], [], run);

    expect(text).toBe('Listo.');
    expect(run).toHaveBeenCalledWith('buscar_productos', { consulta: 'panel' });
    const second = generateContent.mock.calls[1][0].contents;
    // historial: mensaje del cliente, turno del modelo (con su firma) y la respuesta de la función
    expect(second).toHaveLength(3);
    expect(JSON.stringify(second[1])).toContain('abc');
    expect(JSON.stringify(second[2])).toContain('functionResponse');
  });

  it('si un modelo está saturado prueba el siguiente y lo mantiene en la conversación', async () => {
    const model = new GeminiChatModel('clave-de-prueba', 'modelo-a, modelo-b');
    const generateContent = jest
      .fn<(req: { model: string }) => Promise<unknown>>()
      .mockRejectedValueOnce(new Error('{"error":{"code":503,"status":"UNAVAILABLE"}}'))
      .mockResolvedValueOnce({
        functionCalls: [{ id: 'c1', name: 'buscar_productos', args: {} }],
        candidates: [{ content: { role: 'model', parts: [] } }],
      })
      .mockResolvedValueOnce({ text: 'Hola' });
    (model as unknown as { ai: unknown }).ai = { models: { generateContent } };

    const text = await model.respond('s', [{ role: 'user', text: 'hola' }], [], async () => []);
    expect(text).toBe('Hola');
    expect(generateContent.mock.calls.map((c) => c[0].model)).toEqual(['modelo-a', 'modelo-b', 'modelo-b']);
  });

  it('un error que no es de saturación (clave inválida) no prueba otros modelos', async () => {
    const model = new GeminiChatModel('clave-de-prueba', 'modelo-a,modelo-b');
    const generateContent = jest.fn(async () => {
      throw new Error('{"error":{"code":400,"message":"API key not valid"}}');
    });
    (model as unknown as { ai: unknown }).ai = { models: { generateContent } };
    await expect(model.respond('s', [{ role: 'user', text: 'hola' }], [], async () => [])).rejects.toThrow('API key');
    expect(generateContent).toHaveBeenCalledTimes(1);
  });
});
