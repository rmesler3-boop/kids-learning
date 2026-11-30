// Cloudflare Worker. Holds the Gemini key as a secret and returns hints only.
// The browser never sees the key.

import { answerQuestion, MESSAGE_CAP } from './policy.js';

export const MAX_BYTES = 12000;
const ALLOW_DEFAULT = 'https://rmesler3-boop.github.io';

const buckets = new Map();

export function resetRateLimitForTests() {
  buckets.clear();
}

function allowOrigin(env) {
  return (env && env.ALLOWED_ORIGIN) || ALLOW_DEFAULT;
}

function corsHeaders(request, env) {
  const origin = request.headers.get('Origin') || '';
  if (origin !== allowOrigin(env)) return null;
  return {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
    'Cache-Control': 'no-store',
  };
}

function json(status, body, extra) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      ...(extra || {}),
    },
  });
}

function clientIp(request) {
  return request.headers.get('CF-Connecting-IP')
    || (request.headers.get('x-forwarded-for') || '').split(',')[0].trim()
    || 'unknown';
}

function todayKey() {
  return new Date().toISOString().slice(0, 10);
}

export async function allowRequest(env, ip) {
  const limit = Math.max(1, Number(env && env.DAILY_LIMIT) || 40);
  const key = `${ip}|${todayKey()}`;
  if (env && env.TUTOR_LIMITS && typeof env.TUTOR_LIMITS.get === 'function') {
    const cur = Number(await env.TUTOR_LIMITS.get(key) || 0);
    if (cur >= limit) return false;
    await env.TUTOR_LIMITS.put(key, String(cur + 1), { expirationTtl: 60 * 60 * 48 });
    return true;
  }
  if (buckets.size > 5000) buckets.clear();
  const row = buckets.get(key);
  if (!row) {
    buckets.set(key, 1);
    return true;
  }
  if (row >= limit) return false;
  buckets.set(key, row + 1);
  return true;
}

async function readBody(request) {
  const claimed = Number(request.headers.get('content-length') || 0);
  if (claimed > MAX_BYTES) return { error: 'too-big' };
  if (!request.body) return { text: '' };
  const reader = request.body.getReader();
  const chunks = [];
  let received = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    received += value.byteLength;
    if (received > MAX_BYTES) {
      try { await reader.cancel(); } catch { /* already over the cap */ }
      return { error: 'too-big' };
    }
    chunks.push(value);
  }
  const buf = new Uint8Array(received);
  let offset = 0;
  for (const chunk of chunks) {
    buf.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return { text: new TextDecoder().decode(buf) };
}

export async function callGemini(env, { system, contents }) {
  const model = (env && env.GEMINI_MODEL) || 'gemini-3.5-flash-lite';
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
  const base = {
    systemInstruction: { parts: [{ text: system }] },
    contents,
  };
  const send = async generationConfig => {
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-goog-api-key': env.GEMINI_API_KEY,
      },
      body: JSON.stringify({ ...base, generationConfig }),
    });
    return res;
  };
  // Some free-tier model versions reject sampling fields. Retry once without them.
  let res = await send({ maxOutputTokens: 256, temperature: 0.4, candidateCount: 1 });
  if (res.status === 400) res = await send({ maxOutputTokens: 256 });
  if (res.status === 401 || res.status === 403) {
    const err = new Error('key');
    err.code = 'key';
    throw err;
  }
  if (res.status === 429) {
    const err = new Error('busy');
    err.code = 'busy';
    throw err;
  }
  if (!res.ok) {
    const err = new Error('gemini');
    err.code = 'gemini';
    throw err;
  }
  const data = await res.json();
  const parts = (((data || {}).candidates || [])[0] || {}).content;
  const list = (parts && parts.parts) || [];
  return list.filter(p => p && p.text && !p.thought).map(p => p.text).join(' ').trim();
}

export async function handleRequest(request, env = {}, deps = {}) {
  if (request.method === 'GET') {
    return new Response('Henry hint tutor is running.', {
      status: 200,
      headers: { 'content-type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' },
    });
  }
  const cors = corsHeaders(request, env);
  if (request.method === 'OPTIONS') {
    if (!cors) return new Response('Origin not allowed.', { status: 403, headers: { 'Cache-Control': 'no-store' } });
    return new Response(null, { status: 204, headers: cors });
  }
  if (!cors) return json(403, { error: 'This tutor only answers the Learning Lab site.' });
  if (request.method !== 'POST') return json(405, { error: 'Send a question with POST.' }, cors);

  const bodyRead = await readBody(request);
  if (bodyRead.error) return json(413, { error: 'That message is too big. Ask in one or two short sentences.' }, cors);

  let body;
  try {
    body = JSON.parse(bodyRead.text || '{}');
  } catch {
    return json(400, { error: 'Ask in a short sentence.' }, cors);
  }
  const message = String((body && body.message) || '').trim();
  if (!message) return json(400, { error: 'Ask me about one part of this lesson.' }, cors);
  if (message.length > MESSAGE_CAP) return json(413, { error: 'That question is too long. Ask in one or two short sentences.' }, cors);

  const ip = clientIp(request);
  if (!(await allowRequest(env, ip))) {
    return json(429, { error: 'Too many hints today. Try the next step on your own. You can ask again tomorrow.' }, cors);
  }

  const callModel = deps.callModel || (env.GEMINI_API_KEY ? (payload => callGemini(env, payload)) : null);
  if (!callModel) return json(503, { error: "Tutor isn't set up yet." }, cors);

  try {
    const result = await answerQuestion({
      message,
      history: body.history,
      lesson: body.lesson,
      callModel,
    });
    return json(200, { reply: result.reply }, cors);
  } catch (err) {
    if (err && err.code === 'key') return json(503, { error: "Tutor isn't set up yet." }, cors);
    if (err && err.code === 'busy') return json(429, { error: 'The free tutor is busy right now. Try again in a few minutes.' }, cors);
    return json(200, { reply: 'You can do this one step. Look at the example in the task. Do only the first move it shows.' }, cors);
  }
}

export default {
  fetch(request, env) {
    return handleRequest(request, env);
  },
};
