import { createXai } from '@ai-sdk/xai';
import { stepCountIs, streamText } from 'ai';
import { Hono } from 'hono';

import { calculateCaloriesTool } from '../tools.ts';

interface IChatMessage {
  role: 'user' | 'assistant' | 'system';
  content: string;
}

interface RequestBody {
  systemInstruction: string;
  messages: IChatMessage[];
  userMessage: string;
}

const MAX_PAYLOAD = 100_000;

/** `POST /api/ai/grok` — streams Grok output as SSE (`data: {text}` … `data: [DONE]`). */
export const createGrokRoutes = () => {
  const app = new Hono();

  app.post('/ai/grok', async (c) => {
    let body: RequestBody;
    try {
      body = await c.req.json<RequestBody>();
    } catch {
      return c.json({ error: 'Malformed JSON' }, 400);
    }

    const apiKey = process.env.XAI_API_KEY;
    if (!apiKey) {
      return c.json({ error: 'Grok API key not configured' }, 500);
    }

    if (!body?.userMessage || !body.systemInstruction) {
      return c.json({ error: 'Invalid request body' }, 400);
    }

    if (JSON.stringify(body).length > MAX_PAYLOAD) {
      return c.json({ error: 'Payload too large' }, 413);
    }

    const messages: IChatMessage[] = [
      { role: 'system', content: body.systemInstruction },
      ...(Array.isArray(body.messages) ? body.messages : []),
      { role: 'user', content: body.userMessage },
    ];

    try {
      const xai = createXai({ apiKey });

      const result = streamText({
        model: xai('grok-4-1-fast-reasoning'),
        messages,
        temperature: 0.7,
        maxRetries: 0,
        tools: {
          calculate_daily_calories: calculateCaloriesTool,
        },
        stopWhen: stepCountIs(2),
      });

      const encoder = new TextEncoder();
      const stream = new ReadableStream({
        async start(controller) {
          try {
            for await (const chunk of result.textStream) {
              controller.enqueue(
                encoder.encode(`data: ${JSON.stringify({ text: chunk })}\n\n`),
              );
            }
            controller.enqueue(encoder.encode('data: [DONE]\n\n'));
          } catch (error) {
            const msg =
              error instanceof Error ? error.message : 'Unknown error occurred';
            controller.enqueue(
              encoder.encode(`data: ${JSON.stringify({ error: msg })}\n\n`),
            );
          } finally {
            controller.close();
          }
        },
      });

      return new Response(stream, {
        headers: {
          'Content-Type': 'text/event-stream',
          'Cache-Control': 'no-cache',
          Connection: 'keep-alive',
        },
      });
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Unknown error occurred';

      return c.json({ error: message }, 500);
    }
  });

  return app;
};
