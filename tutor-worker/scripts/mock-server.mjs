// Local stand-in for Gemini. It tries to give the answer.
// The worker guard should still return a hint. No API key is used.
//
//   node tutor-worker/scripts/mock-server.mjs
//
// Then point tutor-config.js at http://127.0.0.1:8787 while you try the page
// on http://127.0.0.1:8765. Put the real Worker URL back before you publish.
// ALLOWED_ORIGIN defaults to that local page. Production CORS stays on the
// GitHub Pages origin unless you set ALLOWED_ORIGIN yourself.

import http from 'node:http';
import { handleRequest } from '../src/index.js';

const origin = process.env.ALLOWED_ORIGIN || 'http://127.0.0.1:8765';
const port = Number(process.env.PORT || 8787);
const leak = process.env.MOCK_REPLY
  || 'Yes, it is 36 tagged fish. The answer is 51 remainder 23. The seal has 3 strings. 1960 - 1876 = 84.';

const server = http.createServer(async (req, res) => {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const body = Buffer.concat(chunks);
  const headers = new Headers();
  for (const [key, value] of Object.entries(req.headers)) {
    if (value == null) continue;
    headers.set(key, Array.isArray(value) ? value.join(', ') : String(value));
  }
  const request = new Request('http://127.0.0.1/hint', {
    method: req.method,
    headers,
    body: req.method === 'GET' || req.method === 'HEAD' ? undefined : body,
  });
  const response = await handleRequest(request, {
    ALLOWED_ORIGIN: origin,
    DAILY_LIMIT: process.env.DAILY_LIMIT || '40',
    GEMINI_API_KEY: 'local-mock',
    GEMINI_MODEL: 'mock',
  }, {
    callModel: async () => leak,
  });
  res.statusCode = response.status;
  response.headers.forEach((value, key) => res.setHeader(key, value));
  res.end(Buffer.from(await response.arrayBuffer()));
});

server.listen(port, '127.0.0.1', () => {
  console.log(`Mock hint tutor on http://127.0.0.1:${port} for ${origin}`);
  console.log('The mock model states final answers. Replies should still be hints.');
});
