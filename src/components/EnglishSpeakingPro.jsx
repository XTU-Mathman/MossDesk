import React, { useEffect, useRef, useState } from 'react';
import { Mic, MicOff, Send, Volume2 } from 'lucide-react';
import { api } from '../api.js';
import { STORY_BANK } from '../englishStoryBank.js';
import { renderMarkdownWithLatex } from '../utils/renderMarkdown.js';
function speakEnglish(text, accent = 'en-GB', rate = 1.0) {
  if (typeof window === 'undefined' || !window.speechSynthesis || !text) return;
  try {
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(String(text));
    utter.lang = accent;
    utter.rate = rate;
    const voices = window.speechSynthesis.getVoices() || [];
    const matched = voices.find((v) => v.lang.toLowerCase().startsWith(accent.toLowerCase())) || voices.find((v) => v.lang.toLowerCase().startsWith('en'));
    if (matched) utter.voice = matched;
    window.speechSynthesis.speak(utter);
  } catch { /* ignore */ }
}
// ---------- #27 speech stats ----------
const FILLER_RE = /\b(um+|uh+|erm?|you know|i mean|kind of|sort of|actually|basically|literally)\b/gi;

export function analyzeSpeech(text = '', seconds = 0) {
  const words = text.trim() ? text.trim().split(/\s+/).filter(Boolean).length : 0;
  const counts = {};
  const matches = text.match(FILLER_RE) || [];
  for (const m of matches) {
    const k = m.toLowerCase();
    counts[k] = (counts[k] || 0) + 1;
  }
  const likeHits = (text.match(/(,\s*like\b|\blike,)/gi) || []).length;
  if (likeHits) counts['like(插入语)'] = likeHits;
  const total = Object.values(counts).reduce((a, b) => a + b, 0);
  const wpm = seconds >= 8 && words > 0 ? Math.round((words / seconds) * 60) : 0;
  return { words, counts, total, density: words ? total / words : 0, wpm };
}

export function SpeechStats({ text, seconds }) {
  const s = analyzeSpeech(text, seconds);
  if (!s.words) return null;
  const wpmTip = !s.wpm ? '用麦克风口述满 8 秒以上才能测语速' : s.wpm > 180 ? '偏快，注意停顿和清晰度' : s.wpm >= 110 ? '语速自然（雅思口语约 110–160 词/分钟）' : '偏慢，试着减少长停顿';
  const dens = s.density * 100;
  return (
    <div className="p-2.5 rounded-xl border text-[11px] space-y-1" style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)' }}>
      <div className="flex flex-wrap gap-x-4 gap-y-0.5">
        <span>词数 <b>{s.words}</b></span>
        <span>语速 <b>{s.wpm ? `${s.wpm} WPM` : '—'}</b></span>
        <span>口头禅 <b style={{ color: dens > 6 ? '#b91c1c' : 'inherit' }}>{s.total}</b> 次（{dens.toFixed(1)}%）</span>
      </div>
      <div style={{ color: 'var(--desk-muted)' }}>{wpmTip}</div>
      {s.total > 0 && (
        <div className="flex flex-wrap gap-1">
          {Object.entries(s.counts).map(([k, v]) => (
            <span key={k} className="px-1.5 py-0.5 rounded" style={{ background: 'rgba(220,38,38,.12)', color: '#b91c1c' }}>{k} ×{v}</span>
          ))}
        </div>
      )}
      {dens > 6 && <div style={{ color: '#b91c1c' }}>口头禅偏多：试着用短暂停顿或 “Well, / Let me think…” 代替。</div>}
      <div style={{ color: 'var(--desk-muted)' }}>语速仅在语音听写时按麦克风开启时长估算；打字作答只统计口头禅。</div>
    </div>
  );
}

// ---------- shared dictation hook ----------
export function useDictation(onText, lang = 'en-US') {
  const recRef = useRef(null);
  const [listening, setListening] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const cb = useRef(onText);
  cb.current = onText;

  useEffect(() => {
    if (!listening) return undefined;
    const iv = setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => clearInterval(iv);
  }, [listening]);
  useEffect(() => () => { try { recRef.current?.stop(); } catch { /* noop */ } }, []);

  const toggle = (onUnsupported) => {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) { onUnsupported?.(); return; }
    if (listening && recRef.current) { recRef.current.stop(); setListening(false); return; }
    const rec = new SR();
    rec.lang = lang;
    rec.continuous = true;
    rec.interimResults = false;
    rec.onresult = (e) => {
      const text = Array.from(e.results).slice(e.resultIndex).map((r) => r[0].transcript).join(' ');
      cb.current?.(text);
    };
    rec.onend = () => setListening(false);
    rec.onerror = () => setListening(false);
    recRef.current = rec;
    rec.start();
    setListening(true);
  };
  const reset = () => setSeconds(0);
  return { listening, seconds, toggle, reset };
}

// ---------- #25 dynamic examiner ----------
export function DynamicExam({ cards = [], onSaved, onNotify }) {
  const [cardId, setCardId] = useState(cards[0]?.id || '');
  const [maxTurns, setMaxTurns] = useState(4);
  const [phase, setPhase] = useState('setup'); // setup | running | grading | done
  const [history, setHistory] = useState([]);
  const [answer, setAnswer] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);
  const dict = useDictation((t) => setAnswer((p) => `${p ? `${p} ` : ''}${t}`));
  const endRef = useRef(null);
  const micTotal = useRef(0);

  const card = cards.find((c) => c.id === cardId) || cards[0];
  useEffect(() => { endRef.current?.scrollIntoView({ behavior: 'smooth' }); }, [history, phase]);

  const start = () => {
    if (!card) return;
    const q = card.questions?.[0] || card.title;
    setHistory([{ role: 'examiner', text: q }]);
    setAnswer('');
    setResult(null);
    micTotal.current = 0;
    dict.reset();
    setPhase('running');
    speakEnglish(q, 'en-GB', 0.95);
  };

  const finish = async (hist) => {
    setPhase('grading');
    const transcript = hist.map((h) => `${h.role === 'examiner' ? 'Examiner' : 'Candidate'}: ${h.text}`).join('\n');
    const candidateOnly = hist.filter((h) => h.role === 'candidate').map((h) => h.text).join(' ');
    try {
      const res = await api.runEnglishAi({
        mode: 'grade_speaking',
        prompt_title: `${card.part} · 动态追问 · ${card.title}`,
        prompt_text: '多轮动态追问对话，评分以考生所有回答为准。',
        user_text: `${transcript}\n\n[Candidate answers only]\n${candidateOnly}`,
      });
      setResult(res.essay);
      onSaved?.();
      setPhase('done');
    } catch (err) {
      onNotify?.(err.message);
      setPhase('running');
    }
  };

  const submit = async () => {
    const text = answer.trim();
    if (!text || busy) return;
    if (dict.listening) dict.toggle();
    micTotal.current += dict.seconds;
    dict.reset();
    const hist = [...history, { role: 'candidate', text }];
    setHistory(hist);
    setAnswer('');
    setBusy(true);
    try {
      const res = await api.runEnglishAi({
        mode: 'speaking_followup',
        topic: card.title,
        part: card.part,
        max_turns: maxTurns,
        history: hist,
      });
      if (res.done || !res.question) {
        await finish(hist);
      } else {
        const next = [...hist, { role: 'examiner', text: res.question }];
        setHistory(next);
        speakEnglish(res.question, 'en-GB', 0.95);
      }
    } catch (err) {
      onNotify?.(err.message);
    } finally {
      setBusy(false);
    }
  };

  const allAnswers = history.filter((h) => h.role === 'candidate').map((h) => h.text).join(' ');
  const answered = history.filter((h) => h.role === 'candidate').length;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
      <div className="lg:col-span-7 desk-card rounded-2xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-sm font-bold">🎓 AI 考官动态追问模考</span>
          {phase !== 'setup' && <span className="text-[11px]" style={{ color: 'var(--desk-muted)' }}>第 {Math.min(answered + 1, maxTurns)} / {maxTurns} 轮</span>}
        </div>

        {phase === 'setup' && (
          <div className="space-y-3 text-xs">
            <p style={{ color: 'var(--desk-muted)' }}>考官先念出题卡里的第一个问题，之后会根据你上一句回答的细节继续追问，像真考一样没有固定剧本。需要已配置 AI Key。</p>
            <div className="flex flex-wrap gap-1.5">
              {cards.map((c) => (
                <button key={c.id} type="button" onClick={() => setCardId(c.id)} className="px-2.5 py-1 rounded-lg border text-[11px] cursor-pointer"
                  style={card?.id === c.id ? { backgroundColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)', borderColor: 'var(--desk-accent)' } : { borderColor: 'var(--desk-border)' }}>
                  {c.part} · {c.title.slice(0, 18)}
                </button>
              ))}
            </div>
            <label className="flex items-center gap-2">追问轮数
              <select value={maxTurns} onChange={(e) => setMaxTurns(Number(e.target.value))} className="px-2 py-1 rounded-lg border" style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)' }}>
                {[3, 4, 5, 6].map((n) => <option key={n} value={n}>{n} 轮</option>)}
              </select>
            </label>
            <button type="button" onClick={start} className="px-4 py-1.5 rounded-xl font-semibold cursor-pointer" style={{ backgroundColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)' }}>开始模考</button>
          </div>
        )}

        {phase !== 'setup' && (
          <>
            <div className="space-y-2 max-h-[340px] overflow-y-auto desk-scrollbar pr-1">
              {history.map((h, i) => (
                <div key={i} className={`flex ${h.role === 'candidate' ? 'justify-end' : 'justify-start'}`}>
                  <div className="max-w-[85%] px-3 py-2 rounded-2xl text-xs leading-relaxed"
                    style={h.role === 'candidate' ? { backgroundColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)' } : { backgroundColor: 'var(--desk-card-soft)', border: '1px solid var(--desk-border)' }}>
                    {h.role === 'examiner' && (
                      <button type="button" onClick={() => speakEnglish(h.text, 'en-GB', 0.95)} className="mr-1 align-middle cursor-pointer opacity-70 hover:opacity-100"><Volume2 className="w-3 h-3 inline" /></button>
                    )}
                    {h.text}
                  </div>
                </div>
              ))}
              {(busy || phase === 'grading') && <div className="text-[11px] italic" style={{ color: 'var(--desk-muted)' }}>{phase === 'grading' ? '考官正在综合评分...' : '考官思考追问中...'}</div>}
              <div ref={endRef} />
            </div>

            {phase === 'running' && (
              <>
                <textarea rows={4} value={answer} onChange={(e) => setAnswer(e.target.value)} placeholder="口述（开启语音听写）或输入你的回答，提交后考官会追问..."
                  className="w-full p-3 rounded-xl border outline-none text-sm" style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)' }} />
                <div className="flex items-center justify-between text-xs">
                  <button type="button" onClick={() => dict.toggle(() => onNotify?.('当前环境不支持语音转文字，请直接打字作答'))} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border cursor-pointer"
                    style={{ borderColor: dict.listening ? '#c55b5b' : 'var(--desk-border)', backgroundColor: dict.listening ? '#fdecec' : 'var(--desk-card-soft)', color: dict.listening ? '#a83838' : 'var(--desk-text)' }}>
                    {dict.listening ? <MicOff className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />}{dict.listening ? `停止 ${dict.seconds}s` : '语音作答'}
                  </button>
                  <div className="flex items-center gap-2">
                    {answered >= 1 && <button type="button" disabled={busy} onClick={() => finish(history)} className="px-3 py-1.5 rounded-xl border cursor-pointer disabled:opacity-50" style={{ borderColor: 'var(--desk-border)' }}>提前结束并评分</button>}
                    <button type="button" disabled={busy || !answer.trim()} onClick={submit} className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-xl font-semibold cursor-pointer disabled:opacity-45" style={{ backgroundColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)' }}>
                      <Send className="w-3.5 h-3.5" />回答
                    </button>
                  </div>
                </div>
              </>
            )}
            {phase === 'done' && <button type="button" onClick={() => setPhase('setup')} className="px-3 py-1.5 rounded-xl border text-xs cursor-pointer" style={{ borderColor: 'var(--desk-border)' }}>再来一场</button>}
          </>
        )}
      </div>

      <div className="lg:col-span-5 space-y-3">
        <div className="desk-card rounded-2xl p-4 space-y-2 max-h-[420px] flex flex-col">
          <div className="flex items-center justify-between text-sm font-bold">
            <span>🗣️ 综合点评</span>
            {result && <span className="text-xs" style={{ color: 'var(--desk-accent-strong)' }}>{result.score_label}</span>}
          </div>
          <div className="flex-1 overflow-y-auto desk-scrollbar">
            {result ? <div className="md-preview text-xs leading-relaxed" dangerouslySetInnerHTML={{ __html: renderMarkdownWithLatex(result.feedback_md || '').html }} />
              : <div className="py-10 text-center text-xs" style={{ color: 'var(--desk-muted)' }}>对话结束后，这里显示考官对全程回答的估分与地道改写。</div>}
          </div>
        </div>
        <SpeechStats text={allAnswers + (answer ? ` ${answer}` : '')} seconds={micTotal.current + dict.seconds} />
      </div>
    </div>
  );
}

// ---------- #26 Part 2 story bank ----------
const NOTE_KEY = 'mossdesk_english_story_notes';
export function StoryBank({ onNotify }) {
  const [sel, setSel] = useState(STORY_BANK[0].id);
  const [notes, setNotes] = useState(() => {
    try { return JSON.parse(localStorage.getItem(NOTE_KEY) || '{}'); } catch { return {}; }
  });
  const story = STORY_BANK.find((s) => s.id === sel) || STORY_BANK[0];
  const saveNote = (v) => {
    const next = { ...notes, [story.id]: v };
    setNotes(next);
    localStorage.setItem(NOTE_KEY, JSON.stringify(next));
  };
  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
      <div className="lg:col-span-4 desk-card rounded-2xl p-3 space-y-1.5">
        <div className="text-sm font-bold mb-1">📖 8 个万能故事 = 覆盖几十道 Part 2</div>
        {STORY_BANK.map((s) => (
          <button key={s.id} type="button" onClick={() => setSel(s.id)} className="w-full text-left px-3 py-2 rounded-xl border text-xs cursor-pointer"
            style={sel === s.id ? { backgroundColor: 'var(--desk-accent-soft)', borderColor: 'var(--desk-accent)', color: 'var(--desk-accent-strong)', fontWeight: 600 } : { borderColor: 'var(--desk-border)' }}>
            {s.title}{notes[s.id] ? ' ✅' : ''}
          </button>
        ))}
      </div>
      <div className="lg:col-span-8 desk-card rounded-2xl p-4 space-y-3 text-xs">
        <div className="text-sm font-bold">{story.title}</div>
        <div>
          <div className="font-semibold mb-1">这一个故事可以回答的题目</div>
          <div className="flex flex-wrap gap-1.5">{story.fits.map((f) => <span key={f} className="px-2 py-0.5 rounded-lg" style={{ backgroundColor: 'var(--desk-accent-soft)', color: 'var(--desk-accent-strong)' }}>{f}</span>)}</div>
        </div>
        <div>
          <div className="font-semibold mb-1">四步骨架（每步约 30 秒）</div>
          <ol className="list-decimal pl-5 space-y-0.5 leading-relaxed">{story.beats.map((b) => <li key={b}>{b}</li>)}</ol>
        </div>
        <div>
          <div className="font-semibold mb-1">可直接用的地道表达</div>
          <div className="flex flex-wrap gap-1.5">
            {story.phrases.map((p) => (
              <button key={p} type="button" onClick={() => speakEnglish(p, 'en-GB', 0.9)} className="px-2 py-0.5 rounded-lg border cursor-pointer" style={{ borderColor: 'var(--desk-border)' }}>🔊 {p}</button>
            ))}
          </div>
        </div>
        <div className="p-2.5 rounded-xl" style={{ backgroundColor: 'var(--desk-card-soft)' }}>💡 {story.tip}</div>
        <div>
          <div className="font-semibold mb-1">我的版本（自动保存在本机）</div>
          <textarea rows={6} value={notes[story.id] || ''} onChange={(e) => saveNote(e.target.value)} placeholder="把你自己真实的故事写在这里，背熟这一个，换题时只需调整开头一句..."
            className="w-full p-3 rounded-xl border outline-none leading-relaxed" style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)' }} />
          <div className="mt-1 flex justify-between items-center">
            <span style={{ color: 'var(--desk-muted)' }}>{(notes[story.id] || '').trim() ? (notes[story.id].trim().split(/\s+/).length) : 0} 词（Part 2 作答约 150–200 词）</span>
            <button type="button" disabled={!(notes[story.id] || '').trim()} onClick={() => speakEnglish(notes[story.id], 'en-GB', 0.95)} className="px-2.5 py-1 rounded-lg border cursor-pointer disabled:opacity-40" style={{ borderColor: 'var(--desk-border)' }}>🔊 朗读我的版本</button>
          </div>
        </div>
      </div>
    </div>
  );
}
