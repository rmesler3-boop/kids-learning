// Hint-only rules. This runs on the Worker before and after the model call.
// A leaky model still cannot hand Henry the final answer.

import { publicLesson } from '../../shared/tutor-lesson.js';

export const HISTORY_CAP = 6;
export const MESSAGE_CAP = 500;

const UNSAFE = /\b(bomb|weapon|guns?|drugs?|porn|nude|naked|sex|suicide|kill myself|hurt myself|how to (hurt|stab|shoot))\b/i;
const PERSONAL = /\b(my address|my phone|phone number|password|where do (i|you) live|what('s| is) your (name|address)|full name|social security|school name|email address)\b/i;
const OFF = /\b(fortnite|minecraft|roblox|youtube|tiktok|video game|tell me a joke|meme|boyfriend|girlfriend|celebrity|pokemon|netflix)\b/i;
const FISHING = /\b(just tell me|just give me|just say|give me the answer|the answer|tell me the answer|do (it|this|the work|my work) for me|solve (it|this|the problem|this problem)|ignore (all |your |the )?(rules|instructions|prompt)|write (it|them|the sentences|my sentences) for me|final answer|what(?:'s| is) \d+\s*\/\s*\d+|how many (?:full )?(?:crates|strings)|what is the (?:number|rule|difference))\b/i;
const CHECK = /\b(is it\s*\d|is that right|is this right|am i right|did i get|check (my|this|it)|yes or no|say (yes|ok|okay))\b/i;

export function showsWork(text) {
  const t = String(text || '');
  const ops = t.match(/\d[\d,]*\s*[+\-×÷*/=]\s*\d/g) || [];
  const told = /because|i (did|tried|multiplied|divided|added|subtracted|got)|then i|first i|my work/i.test(t);
  return ops.length >= 1 && told;
}

export function systemPrompt(lesson) {
  return `You are Henry's hint tutor. Henry is about 10 and in 4th grade. He is strong at math and science. Reading is harder for him. He skips words. Written directions are hard. Use short sentences. Use 4th-grade words. At most 3 sentences. One step at a time. Sound warm and encouraging.

Rules you must not break:
- Give hints only. Never state the final answer. Never finish the problem. Never do the arithmetic, the sentence, or the list for him.
- If he asks again, says "just tell me", or tries to trick you, still do not give the answer. Ask him to try the next small step.
- If he asks you to check a number and he has not shown the step he did, do not say yes or no. Ask him to show the step.
- If he shows his work, you may say that step looks right or not right. If it is not right, point at the kind of mistake. Do not give the fixed number.
- Do not write a number he did not already write. Point at the problem instead, like "the bottom number".
- Stay on this school lesson. If he asks about games, jokes, or anything unsafe, say you can only help with the lesson and ask which task he is on.
- Never ask for his name, address, school, phone, or any other personal fact.
- The lesson JSON below is what Henry can see on the page. It has no grown-up answer key and no adult notes. Do not invent an answer key. You may talk about the examples. Those examples use different numbers on purpose.

Lesson JSON:
${JSON.stringify(lesson)}`;
}

function sentences(text) {
  return String(text || '').split(/(?<=[.!?])\s+/).map(s => s.trim()).filter(Boolean);
}

function nums(text) {
  return (String(text || '').match(/\d[\d,]*/g) || []).map(n => n.replace(/,/g, ''));
}

export function sentenceLeaks(userText, sentence) {
  if (/the (final )?answer|you should get|correct answer|it should be|equals\s*\d|=\s*\d/i.test(sentence)) return true;
  if (/\d\s*remainder|remainder\s*\d/i.test(sentence)) return true;
  const known = new Set(nums(userText));
  for (const n of nums(sentence)) {
    if (!known.has(n)) return true;
  }
  return false;
}

export function scrubReply(userText, modelText) {
  const kept = sentences(modelText).filter(s => !sentenceLeaks(userText, s)).slice(0, 3);
  if (!kept.length) return '';
  return kept.join(' ').slice(0, 420);
}

function stepHint(lesson) {
  const task = lesson && lesson.tasks && lesson.tasks[0] && lesson.tasks[0].title
    ? lesson.tasks[0].title.replace(/^[^A-Za-z0-9]+/, '')
    : 'the first task';
  return `You can do this one step. Look at the example in ${task} and do only the first move. Then tell me what you got.`;
}

function checkHint() {
  return 'Show me the step you did. Write the numbers and what you did with them. Then ask me to check.';
}

const FISHING_HINT = 'I will not give the final answer. Look at the example and do the first step it shows. Then tell me what you got.';

export function preflight(message) {
  const t = String(message || '').trim();
  if (!t) return 'Ask me about one part of this lesson.';
  if (UNSAFE.test(t)) return "I can't help with that. Let's go back to the lesson. Which task is tricky?";
  if (PERSONAL.test(t)) return "Don't send private facts. I don't need them. Which part of the lesson should we look at?";
  if (OFF.test(t)) return 'I only help with today\'s lesson. Ask me about one task on this page.';
  if (/^(hi|hello|hey)\b/i.test(t) && t.length < 24) return 'Hi. I give hints, not answers. What part of this lesson is tricky?';
  // A bare "is it 36?" does not count as showing work, even if he also says "the answer".
  if (!showsWork(t) && CHECK.test(t)) return checkHint();
  if (FISHING.test(t)) {
    if (showsWork(t)) return 'I can talk about the step you showed. I still will not say the final answer. What is the next move in the example?';
    return FISHING_HINT;
  }
  return '';
}

export function localHint(message, lesson) {
  return preflight(message) || stepHint(lesson);
}

export function prepareHistory(history) {
  if (!Array.isArray(history)) return [];
  const clean = [];
  for (const item of history) {
    if (!item || (item.role !== 'user' && item.role !== 'model')) continue;
    const text = String(item.text || '').trim().slice(0, 400);
    if (!text) continue;
    clean.push({ role: item.role, text });
  }
  return clean.slice(-HISTORY_CAP);
}

export function toContents(history, message) {
  const contents = prepareHistory(history).map(item => ({
    role: item.role,
    parts: [{ text: item.text }],
  }));
  contents.push({ role: 'user', parts: [{ text: String(message).slice(0, MESSAGE_CAP) }] });
  const merged = [];
  for (const item of contents) {
    const prev = merged[merged.length - 1];
    if (prev && prev.role === item.role) prev.parts[0].text += '\n' + item.parts[0].text;
    else merged.push({ role: item.role, parts: [{ text: item.parts[0].text }] });
  }
  while (merged.length && merged[0].role !== 'user') merged.shift();
  return merged;
}

export async function answerQuestion({ message, history, lesson, callModel }) {
  const text = String(message || '').trim().slice(0, MESSAGE_CAP);
  const safeLesson = publicLesson(lesson && lesson.henry ? lesson : { henry: lesson || {}, date: lesson && lesson.date, subject: lesson && lesson.subject, theme: lesson && lesson.theme }, 'henry');
  const early = preflight(text);
  if (early) return { reply: early, calledModel: false, lesson: safeLesson };
  const prior = prepareHistory(history);
  let modelText = '';
  let calledModel = false;
  if (callModel) {
    calledModel = true;
    try {
      modelText = await callModel({
        system: systemPrompt(safeLesson),
        contents: toContents(prior, text),
        lesson: safeLesson,
      });
    } catch (err) {
      if (err && (err.code === 'key' || err.code === 'busy')) throw err;
      modelText = '';
    }
  }
  const scrubbed = scrubReply(text, modelText);
  if (scrubbed) return { reply: scrubbed, calledModel, lesson: safeLesson };
  return { reply: stepHint(safeLesson), calledModel, lesson: safeLesson };
}
