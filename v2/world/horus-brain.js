// Ask HORUS, the brain. Two halves: the prepared bank answers what it recognises; anything else can go to a small free model that runs on the visitor's own computer (WebLLM).
// No account, no key, no server. The model is only downloaded after the visitor asks for it.
import { ALL, BANK } from './horus-bank.js';
export { BANK };
export * as flow from './horus-flow.js';
export const MODEL = { id: 'Qwen3-0.6B-q4f16_1-MLC', size: '350 MB' };
const STOP = new Set('whats hows whos whens wheres im ive id youre its a an the is are was were be been am do does did to of in on at by it its this that these those i me my you your we our us he his him and or but so if as with for from about can could would should will shall may might have has had how what when where who why which there here just really please tell explain ethan horus use using used get got make thing things like some any much many more into than then'.split(' '));
const SAME = { cite: 'sourc', citat: 'sourc', referenc: 'sourc', proven: 'sourc', traceabl: 'trac', traceabil: 'trac', verifi: 'check', valid: 'check', fact: 'check', automat: 'automat', deleg: 'automat', prioriti: 'first', prioritis: 'first', blocker: 'stuck', block: 'stuck', bot: 'agent', assist: 'agent', agent: 'agent', hallucin: 'invent', fabricat: 'invent', privat: 'privat', privaci: 'privat', secur: 'safe', compani: 'compani', organiz: 'compani', busines: 'compani', essai: 'writ', written: 'writ', wrote: 'writ', write: 'writ', studi: 'learn', lazi: 'lazy', lazier: 'lazy', smart: 'smart', smarter: 'smart', dumb: 'smart', dumber: 'smart', bui: 'buy', purchas: 'buy', price: 'buy', cost: 'cost', falcon: 'falcon', bird: 'falcon', mistak: 'wrong', error: 'wrong', incorrect: 'wrong', job: 'job', peopl: 'human', person: 'human', human: 'human', llm: 'model', begin: 'start' };
const stem = w => { let s = w.replace(/(ational|ization|isation)$/, 'iz').replace(/(ingly|edly|ing|ed|ly|ies|es|s|er|ment|ness)$/, ''); if (s.length < 3) s = w; s = s.replace(/y$/, 'i').replace(/e$/, ''); s = s.replace(/(.)\1$/, '$1'); return SAME[w] || SAME[s] || s; };
const words = t => { const w = t.toLowerCase().replace(/[’']/g, '').replace(/[^a-z0-9%]+/g, ' ').trim().split(' ').filter(Boolean), k = w.filter(x => !STOP.has(x)); return [...new Set((k.length ? k : w).map(stem))]; };
const flat = t => t.toLowerCase().replace(/[’'“”"]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
export const SURE = .56;
const DOC = ALL.map((x, i) => ({ i, key: flat(x.q), ph: [words(x.q), ...x.alt.split(', ').map(words)], all: new Set([...words(x.q), ...x.alt.split(', ').flatMap(words)]), body: new Set(words(x.a)) }));
const df = {}; DOC.forEach(d => d.all.forEach(w => { df[w] = (df[w] || 0) + 1; }));
const idf = w => Math.log(1 + 100 / (df[w] || .6)), sum = a => a.reduce((n, w) => n + idf(w), 0);
// how close a question is to each of the hundred: 1 is the same question, 0 has nothing in common
const PRIVATE = ALL.findIndex(x => x.q.includes('private life'));   // anything unfamiliar about Ethan himself gets this prepared answer, never the model
export function rank(text) { const r = score(text); if (r[0].s < SURE && /\b(ethans?|he|hes|him|his)\b/i.test(text.replace(/ethan[’']s (site|website|page|horus)/gi, ''))) { const k = r.findIndex(x => x.i === PRIVATE), [x] = r.splice(k, 1); r.unshift({ ...x, s: SURE }); } return r; }
function score(text) { const k = flat(text), q = words(text), Q = sum(q) || 1, vague = q.every(w => w === 'ai' || w === 'model') ? .5 : 1;
  return DOC.map(d => { if (d.key === k) return { ...ALL[d.i], i: d.i, s: 1 }; const cover = sum(q.filter(w => d.all.has(w))) / Q, soft = sum(q.filter(w => d.all.has(w) || d.body.has(w))) / Q;
    const best = Math.max(...d.ph.map((p, n) => { const hit = sum(q.filter(w => p.includes(w))); return hit / (.55 * Q + .45 * sum(p)) * (n ? .94 : 1); })); return { ...ALL[d.i], i: d.i, s: vague * Math.min(.99, .6 * best + .32 * cover + .08 * soft) }; }).sort((a, b) => b.s - a.s); }

// three to ask next: same topic first, never one already asked
export const next = (i, asked, n = 3) => { const t = ALL[i]?.topic, r = i >= 0 ? rank(ALL[i].q + ' ' + ALL[i].alt).filter(x => x.i !== i && !asked.has(x.i)) : ALL.map((x, j) => ({ ...x, i: j })).filter(x => !asked.has(x.i)); return [...r.filter(x => x.topic === t).slice(0, n - 1), ...r.filter(x => x.topic !== t)].slice(0, n); };

// while someone is still typing: whole words as above, plus the start of the last word
export const suggest = t => { const last = flat(t).split(' ').pop(); return rank(t).map(x => ({ ...x, s: x.s + (last.length > 2 && flat(x.q + ' ' + x.alt).split(' ').some(w => w.startsWith(last)) ? .3 : 0) })).filter(x => x.s > .28).sort((a, b) => b.s - a.s).slice(0, 3).map(x => x.q); };

/* ---------- the model on the visitor's computer ---------- */
let engine = null, loading = null;
export const ready = () => !!engine;
export async function able() { try { if (!navigator.gpu || /iPhone|iPad|Android|Mobile/i.test(navigator.userAgent)) return false; const a = await navigator.gpu.requestAdapter(); return !!a && a.features.has('shader-f16') && (navigator.deviceMemory || 8) >= 4; } catch { return false; } }
export function load(onStep, id = MODEL.id) { return loading ||= (async () => { const { CreateWebWorkerMLCEngine } = await import('./vendor/web-llm.js');
  const w = new Worker(new URL('./horus-ai-worker.js', import.meta.url), { type: 'module' });
  try { engine = await new Promise((ok, no) => { w.onerror = e => no(Error(e.message || 'worker')); CreateWebWorkerMLCEngine(w, id, { initProgressCallback: p => onStep?.(p.progress, p.text) }, { context_window_size: 2048 }).then(ok, no); }); } catch (e) { w.terminate(); loading = null; throw e; } })(); }
const RULES = 'You are HORUS, the demo assistant on Ethan’s portfolio website. Facts: HORUS is Ethan’s personal system of notes, goals and AI agents. It is made for him alone; visitors cannot use it. It has no fitness tracking, medical, legal or work-shift features. AI gathers, drafts and reminds; people keep judgment, taste and care. Reply in one or two short, plain sentences. For a question about another job or person, say how they could borrow the idea, without saying HORUS does it. For questions about using AI at work, school or home, give one practical tip. Never invent features or facts about Ethan. If the topic has nothing to do with AI, work, learning or HORUS, say it is outside what you cover.';
const SHOW = [['What’s the weather tomorrow?', 'That’s outside what I cover. Ask me about HORUS, workflows or checking sources.'], ['Could HORUS help me learn guitar?', 'HORUS is built only for Ethan, but the idea carries over: let AI plan and remind, and do the practice yourself.'], ['How would a lawyer use this?', 'A lawyer could borrow the idea: let AI gather and draft, and keep the judgment and the final read for themselves.'], ['How do I get my team to use AI?', 'Start with one small, repeated task and show the time it saves. People trust results more than promises.']];
export async function think(text, last, onText) { const near = rank(text).slice(0, 3), notes = near.map(x => `Q: ${x.q}\nA: ${x.a}`).join('\n');
  const messages = [{ role: 'system', content: `${RULES}\n\nNotes:\n${notes}` }, ...SHOW.flatMap(([u, h]) => [{ role: 'user', content: u }, { role: 'assistant', content: h }]), ...(last ? [{ role: 'user', content: last[0].slice(0, 300) }, { role: 'assistant', content: last[1].slice(0, 400) }] : []), { role: 'user', content: text.slice(0, 500) }];
  let out = ''; const s = await engine.chat.completions.create({ messages, stream: true, max_tokens: 90, temperature: .2, top_p: .9, frequency_penalty: .3, presence_penalty: 0, extra_body: { enable_thinking: false } });
  const tidy = t => t.replace(/<think>[\s\S]*?(<\/think>|$)/g, '').replace(/[*#`]/g, '').trimStart();
  for await (const c of s) { out += c.choices[0]?.delta?.content || ''; const t = tidy(out); if (t) onText(t); }
  let t = tidy(out).replace(/\s+/g, ' ').trim(); const three = t.match(/[^.!?]+[.!?]+[”"]?\s*/g); if (three?.length > 3) t = three.slice(0, 3).join('').trim(); if (!/[.!?”"]$/.test(t)) { const cut = Math.max(t.lastIndexOf('. '), t.lastIndexOf('! '), t.lastIndexOf('? ')); if (cut > 20) t = t.slice(0, cut + 1); } return t; }
export const stop = () => engine?.interruptGenerate();
