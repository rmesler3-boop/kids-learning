// Lesson text the hint tutor is allowed to see.
// Grown-up notes, the answer key, and "show answer" lines are left out.

export function textOf(value) {
  return String(value ?? '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p>/gi, '\n')
    .replace(/<\/(li|h\d|div|tr)>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/[ \t]{2,}/g, ' ')
    .trim();
}

function clip(value, max) {
  const s = textOf(value);
  return s.length > max ? s.slice(0, max) : s;
}

function taskFrom(t) {
  if (!t || typeof t !== 'object') return null;
  const sheets = Array.isArray(t.sheets) ? t.sheets : (t.sheet ? [t.sheet] : (Array.isArray(t.questions) ? t.questions : []));
  const pics = Array.isArray(t.pics) ? t.pics : (Array.isArray(t.pictures) ? t.pictures : []);
  return {
    title: clip(t.title, 160),
    teach: clip(t.teach, 1400),
    questions: sheets.map(s => clip(s, 900)).filter(Boolean).slice(0, 8),
    pictures: pics.map(p => clip(Array.isArray(p) ? p[1] : p, 200)).filter(Boolean).slice(0, 6),
  };
}

// input is a day file ({ henry, frankie, ... }) or an already-public lesson.
// Only allowlisted student fields are copied. parentKey, adult, and setup are ignored.
export function publicLesson(input, kid = 'henry') {
  if (!input || typeof input !== 'object') return null;
  const src = input[kid] && typeof input[kid] === 'object' ? input[kid] : input;
  if (!src || typeof src !== 'object') return null;
  if (kid !== 'henry' && input[kid]) return null;

  const tasks = [];
  if (Array.isArray(src.flow)) {
    for (const t of src.flow) {
      const task = taskFrom(t);
      if (task && (task.teach || task.questions.length || task.title)) tasks.push(task);
    }
  } else if (Array.isArray(src.tasks)) {
    for (const t of src.tasks) {
      const task = taskFrom(t);
      if (task && (task.teach || task.questions.length || task.title)) tasks.push(task);
    }
  } else {
    if (src.intro) tasks.push({ title: 'Introduction', teach: clip(src.intro, 1400), questions: [], pictures: [] });
    if (Array.isArray(src.steps) && src.steps.length) {
      tasks.push({ title: 'Steps', teach: clip(src.steps.map(textOf).join('\n'), 1400), questions: [], pictures: [] });
    }
    if (Array.isArray(src.worksheet) && src.worksheet.length) {
      tasks.push({ title: 'Worksheet', teach: '', questions: src.worksheet.map(s => clip(s, 900)).slice(0, 12), pictures: [] });
    }
  }

  const passage = Array.isArray(src.passage)
    ? src.passage.slice(0, 8).map(c => ({
      text: clip(c && c.text, 900),
      question: clip(c && (c.q || c.question), 300),
    })).filter(c => c.text || c.question)
    : [];

  const words = Array.isArray(src.words)
    ? src.words.slice(0, 24).map(w => Array.isArray(w) ? `${clip(w[0], 40)}: ${clip(w[1], 160)}` : clip(w, 200)).filter(Boolean)
    : [];

  const lesson = {
    date: clip(input.date || src.date || '', 20),
    subject: clip(input.subject || src.subject || '', 40),
    theme: clip(input.theme || src.theme || '', 80),
    title: clip(src.title, 160),
    mission: clip(src.mission || '', 600),
    done: clip(src.done || '', 400),
    note: clip(src.sheetNote || src.note || '', 240),
    words,
    tasks: tasks.slice(0, 12),
    passage,
  };

  if (JSON.stringify(lesson).length > 7000) {
    lesson.tasks = lesson.tasks.map(t => ({ ...t, teach: t.teach.slice(0, 420) }));
    lesson.passage = lesson.passage.map(c => ({ text: c.text.slice(0, 320), question: c.question }));
  }
  return lesson;
}
