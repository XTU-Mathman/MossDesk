import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  FileText,
  Headphones,
  Mic,
  MicOff,
  Pause,
  Play,
  Repeat,
  RotateCw,
  Shuffle,
  Upload,
  Volume2,
} from 'lucide-react';
import { api } from '../api.js';

const ACCENT_POOL = ['en-GB', 'en-US', 'en-AU', 'en-IN'];

export function speakEnglishTTS(text, accent = 'en-GB', rate = 1.0, onEnd) {
  if (typeof window === 'undefined' || !window.speechSynthesis || !text) return;
  try {
    const resolvedAccent = accent === 'random'
      ? ACCENT_POOL[Math.floor(Math.random() * ACCENT_POOL.length)]
      : accent;
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(String(text));
    utter.lang = resolvedAccent;
    utter.rate = rate;
    const voices = window.speechSynthesis.getVoices() || [];
    const matched = voices.find((v) => v.lang.toLowerCase().startsWith(resolvedAccent.toLowerCase()))
      || voices.find((v) => v.lang.toLowerCase().startsWith('en'));
    if (matched) utter.voice = matched;
    if (onEnd) utter.onend = onEnd;
    window.speechSynthesis.speak(utter);
  } catch { /* ignore */ }
}

// Feature 6: Prefer cached real human pronunciation MP3 (/api/english/audio), fallback seamlessly to TTS
let activeAudioEl = null;
export function playEnglishWord(word, accent = 'en-GB', useHumanCache = true) {
  const clean = String(word || '').trim();
  if (!clean) return;
  const resolved = accent === 'random' ? ACCENT_POOL[Math.floor(Math.random() * 2)] : accent;
  if (useHumanCache && clean.length <= 40 && !/\s{2,}/.test(clean)) {
    try {
      if (activeAudioEl) {
        activeAudioEl.pause();
        activeAudioEl = null;
      }
      const ukOrUs = resolved.toLowerCase().includes('us') ? 'us' : 'uk';
      const audio = new Audio(api.getEnglishAudioUrl(clean, ukOrUs));
      activeAudioEl = audio;
      audio.onerror = () => speakEnglishTTS(clean, resolved, 0.94);
      audio.play().catch(() => speakEnglishTTS(clean, resolved, 0.94));
      return;
    } catch { /* fallback below */ }
  }
  speakEnglishTTS(clean, resolved, 0.94);
}

// Parse .lrc or .srt/.vtt subtitle text into [{ start, end, text }]
function parseLrcOrSrt(raw = '') {
  const text = String(raw || '').replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').trim();
  if (!text) return [];
  // LRC format: [00:12.34] Sentence
  if (/\[\d{1,2}:\d{2}(?:\.\d{1,3})?\]/.test(text)) {
    const cues = [];
    for (const line of text.split('\n')) {
      const m = line.match(/\[(\d{1,2}):(\d{2})(?:\.(\d{1,3}))?\](.*)/);
      if (m) {
        const sec = Number(m[1]) * 60 + Number(m[2]) + (m[3] ? Number(`0.${m[3]}`) : 0);
        const body = m[4].trim();
        if (body) cues.push({ start: sec, end: sec + 5, text: body });
      }
    }
    cues.sort((a, b) => a.start - b.start);
    for (let i = 0; i < cues.length - 1; i++) {
      cues[i].end = Math.max(cues[i].start + 0.5, cues[i + 1].start);
    }
    return cues;
  }
  // SRT / VTT format
  const toSec = (s) => {
    const p = s.trim().replace(',', '.').split(':').map(Number);
    if (p.length === 3) return p[0] * 3600 + p[1] * 60 + p[2];
    if (p.length === 2) return p[0] * 60 + p[1];
    return 0;
  };
  const cues = [];
  for (const blk of text.split(/\n{2,}/)) {
    const lines = blk.split('\n').map((l) => l.trim()).filter(Boolean);
    const ti = lines.findIndex((l) => l.includes('-->'));
    if (ti >= 0) {
      const [s, e] = lines[ti].split('-->').map((x) => toSec(x.trim().split(/\s+/)[0]));
      const body = lines.slice(ti + 1).join(' ').replace(/<[^>]+>/g, '').trim();
      if (body) cues.push({ start: s, end: Math.max(s + 0.5, e), text: body });
    }
  }
  return cues;
}

// Feature 8: IELTS Section 1 Drill Generator (UK Postcodes, Phones, Prices, Dates, Spelled Names)
function generateIeltsS1Drill() {
  const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
  const randDigit = () => Math.floor(Math.random() * 10);
  const surnames = ['MACAULAY', 'CHAMBERS', 'HENDERSON', 'GALLAGHER', 'WHITAKER', 'KENSINGTON', 'BURLINGTON', 'THORNTON'];
  const months = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const postPrefixes = ['SW1A', 'EC2N', 'NW3', 'W1K', 'SE10', 'OX1', 'CB2', 'EH1'];
  const letters = 'ABCDEFGHJKLMNPRSTUWXYZ';

  const phone = `07${randDigit()}${randDigit()} ${randDigit()}${randDigit()}${randDigit()} ${randDigit()}${randDigit()}${randDigit()}`;
  const postcode = `${pick(postPrefixes)} ${1 + Math.floor(Math.random() * 9)}${pick(letters)}${pick(letters)}`;
  const priceNum = `${18 + Math.floor(Math.random() * 140)}.${pick(['00', '25', '50', '75', '90'])}`;
  const day = 1 + Math.floor(Math.random() * 28);
  const month = pick(months);
  const surname = pick(surnames);

  return [
    {
      id: 's1-name',
      label: '人名逐字母拼读',
      answer: surname,
      spoken: `My surname is ${surname.toLowerCase()}, that is spelled ${surname.split('').join(', ')}.`,
      hint: `${surname.length} 个字母（忽略大小写）`,
    },
    {
      id: 's1-postcode',
      label: '英国邮编',
      answer: postcode,
      spoken: `The residential postcode is ${postcode.replace(/\s+/g, ', ').split('').join(' ')}.`,
      hint: '格式如 SW1A 2AA',
    },
    {
      id: 's1-phone',
      label: '联系电话',
      answer: phone.replace(/\s+/g, ''),
      spoken: `You can reach the reception desk on ${phone.replace(/0/g, 'oh ').split('').join(' ')}.`,
      hint: '输入连续数字（不含空格）',
    },
    {
      id: 's1-price',
      label: '英镑费用',
      answer: priceNum,
      spoken: `The weekly membership fee including gym access is ${priceNum.split('.')[0]} pounds and ${priceNum.split('.')[1]} pence.`,
      hint: '输入数字金额如 45.50',
    },
    {
      id: 's1-date',
      label: '预约日期',
      answer: `${day} ${month}`,
      spoken: `Your orientation session has been scheduled for ${day} ${month}.`,
      hint: '格式如 14 October',
    },
  ];
}

export function EnglishListeningPanel({ materials = [], targetExam, onLogged, onNotify }) {
  const [subMode, setSubMode] = useState('dictation'); // 'dictation' | 'mock' | 's1' | 'local_sync'
  const [selectedId, setSelectedId] = useState(materials[0]?.id || '');
  const [accent, setAccent] = useState(targetExam === 'IELTS' ? 'en-GB' : 'en-US');
  const [rate, setRate] = useState(1.0);
  const [showScript, setShowScript] = useState(false);
  const [showCn, setShowCn] = useState(false);
  const [activeSentIdx, setActiveSentIdx] = useState(-1);
  const [blankInputs, setBlankInputs] = useState({});
  const [checked, setChecked] = useState(false);

  // Feature 9: Shadowing Microphone Recording per sentence
  const [recordingIdx, setRecordingIdx] = useState(-1);
  const [shadowRecordings, setShadowRecordings] = useState({});
  const mediaRecRef = useRef(null);
  const recChunksRef = useRef([]);

  // Feature 10: Mock Exam Choice Questions state
  const [mockAnswers, setMockAnswers] = useState({});
  const [mockSubmitted, setMockSubmitted] = useState(false);
  const [highlightEvidenceIdx, setHighlightEvidenceIdx] = useState(-1);

  // Feature 8: IELTS S1 Devil Drill state
  const [s1Items, setS1Items] = useState(() => generateIeltsS1Drill());
  const [s1Inputs, setS1Inputs] = useState({});
  const [s1Checked, setS1Checked] = useState(false);

  // Feature 7: Local MP3 + LRC/SRT Sync Player with A-B Sentence Loop
  const [localAudioUrl, setLocalAudioUrl] = useState('');
  const [localAudioName, setLocalAudioName] = useState('');
  const [localCues, setLocalCues] = useState([]);
  const [localCurTime, setLocalCurTime] = useState(0);
  const [loopCueIdx, setLoopCueIdx] = useState(-1);
  const [blindMask, setBlindMask] = useState(false);
  const localAudioRef = useRef(null);
  const audioInputRef = useRef(null);
  const subInputRef = useRef(null);

  const current = materials.find((m) => m.id === selectedId) || materials[0];

  useEffect(() => {
    setBlankInputs({});
    setChecked(false);
    setActiveSentIdx(-1);
    setMockAnswers({});
    setMockSubmitted(false);
    setHighlightEvidenceIdx(-1);
    if (current?.accent && accent !== 'random') setAccent(current.accent);
  }, [selectedId]);

  const activeLocalCueIdx = useMemo(() => {
    return localCues.findIndex((c) => localCurTime >= c.start && localCurTime < c.end);
  }, [localCues, localCurTime]);

  const playFullPassage = () => {
    if (!current?.sentences?.length) return;
    let idx = 0;
    const next = () => {
      if (idx >= current.sentences.length) {
        setActiveSentIdx(-1);
        return;
      }
      setActiveSentIdx(idx);
      const curIdx = idx;
      idx += 1;
      speakEnglishTTS(current.sentences[curIdx].en, accent, rate, () => setTimeout(next, 350));
    };
    next();
  };

  // Feature 9: Start / Stop Shadowing Recording
  const handleToggleShadowRecord = async (idx) => {
    if (recordingIdx === idx && mediaRecRef.current) {
      mediaRecRef.current.stop();
      setRecordingIdx(-1);
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      onNotify?.('当前环境暂不支持麦克风录音跟读');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      recChunksRef.current = [];
      const rec = new MediaRecorder(stream);
      rec.ondataavailable = (ev) => {
        if (ev.data.size > 0) recChunksRef.current.push(ev.data);
      };
      rec.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(recChunksRef.current, { type: 'audio/webm' });
        const url = URL.createObjectURL(blob);
        setShadowRecordings((prev) => ({ ...prev, [idx]: url }));
        onNotify?.(`第 ${idx + 1} 句影子跟读录音已完成，可点击回放对比原音`);
      };
      mediaRecRef.current = rec;
      rec.start();
      setRecordingIdx(idx);
    } catch {
      onNotify?.('无法访问麦克风，请检查系统麦克风权限');
    }
  };

  const handleCheckDictation = async () => {
    setChecked(true);
    let total = 0;
    let right = 0;
    (current?.sentences || []).forEach((s, si) => {
      (s.blanks || []).forEach((b, bi) => {
        total += 1;
        const val = (blankInputs[`${si}-${bi}`] || '').trim().toLowerCase();
        if (val === b.toLowerCase()) right += 1;
      });
    });
    try {
      await api.logEnglishStudy({ minutes: 8, listening: true });
      onLogged?.();
    } catch { /* ignore */ }
    onNotify?.(`听写核对完成：正确 ${right} / ${total} 处（已计入今日热力图打卡）`);
  };

  const handleSubmitMock = async () => {
    setMockSubmitted(true);
    const qs = current?.questions || [];
    const right = qs.filter((q, i) => mockAnswers[i] === q.answer).length;
    try {
      await api.logEnglishStudy({ minutes: 6, listening: true });
      onLogged?.();
    } catch { /* ignore */ }
    onNotify?.(`听力模拟交卷完成：答对 ${right} / ${qs.length} 题（已计入今日热力图）`);
  };

  const renderSentenceWithBlanks = (sent, si) => {
    const words = sent.en.split(/(\s+)/);
    const blanks = sent.blanks || [];
    const blankUsed = new Set();
    return words.map((tok, ti) => {
      const clean = tok.replace(/[^a-zA-Z-]/g, '').toLowerCase();
      const bIdx = blanks.findIndex((b, idx) => !blankUsed.has(idx) && b.toLowerCase() === clean);
      if (bIdx >= 0 && !showScript) {
        blankUsed.add(bIdx);
        const key = `${si}-${bIdx}`;
        const val = blankInputs[key] || '';
        const isRight = checked && val.trim().toLowerCase() === blanks[bIdx].toLowerCase();
        const isWrong = checked && !isRight;
        const suffix = tok.slice(tok.toLowerCase().indexOf(clean) + clean.length);
        return (
          <span key={ti} className="inline-flex items-center mx-0.5">
            <input
              type="text"
              value={val}
              onChange={(e) => setBlankInputs((prev) => ({ ...prev, [key]: e.target.value }))}
              placeholder={`填空(${blanks[bIdx].length}字母)`}
              className="w-28 px-2 py-0.5 rounded-md border text-xs font-mono outline-none text-center"
              style={{
                borderColor: isRight ? '#4b7339' : isWrong ? '#c55b5b' : 'var(--desk-accent)',
                backgroundColor: isRight ? '#e7f4e4' : isWrong ? '#fdecec' : 'var(--desk-card)',
                color: 'var(--desk-text)',
              }}
            />
            {isWrong && <span className="ml-1 text-[11px] font-semibold text-emerald-700">({blanks[bIdx]})</span>}
            {suffix}
          </span>
        );
      }
      return <span key={ti}>{tok}</span>;
    });
  };

  return (
    <div className="space-y-4">
      {/* Mode Switcher Bar */}
      <div className="desk-card rounded-2xl p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex flex-wrap items-center gap-1.5">
          {[
            { id: 'dictation', label: '🎧 精听填空 & 影子跟读' },
            { id: 'mock', label: '📝 真题选择题模拟考' },
            { id: 's1', label: '🔢 雅思 S1 数字/邮编/拼读魔鬼专项' },
            { id: 'local_sync', label: '💿 本地真题 MP3 + LRC/SRT 同步精听' },
          ].map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => setSubMode(m.id)}
              className="px-3 py-1.5 rounded-xl font-medium cursor-pointer transition"
              style={
                subMode === m.id
                  ? { backgroundColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)' }
                  : { backgroundColor: 'var(--desk-card-soft)', color: 'var(--desk-text)', border: '1px solid var(--desk-border)' }
              }
            >
              {m.label}
            </button>
          ))}
        </div>

        {/* Multi-accent selector (#12) */}
        <div className="flex items-center gap-1.5">
          <select
            value={accent}
            onChange={(e) => setAccent(e.target.value)}
            className="px-2.5 py-1 rounded-xl border outline-none"
            style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)' }}
            title="多国口音训练（随机混合口音还原雅思真实考场）"
          >
            <option value="en-GB">🇬🇧 雅思英音</option>
            <option value="en-US">🇺🇸 四六级美音</option>
            <option value="en-AU">🇦🇺 澳式英语</option>
            <option value="en-IN">🇮🇳 印式英语</option>
            <option value="random">🎲 随机混合口音</option>
          </select>
          {[0.75, 1.0, 1.25].map((r) => (
            <button
              key={r}
              type="button"
              onClick={() => {
                setRate(r);
                if (localAudioRef.current) localAudioRef.current.playbackRate = r;
              }}
              className="px-2 py-1 rounded-lg border cursor-pointer tabular-nums"
              style={rate === r ? { backgroundColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)', borderColor: 'var(--desk-accent)' } : { borderColor: 'var(--desk-border)' }}
            >
              {r}x
            </button>
          ))}
        </div>
      </div>

      {/* Mode A: IELTS Section 1 Devil Drill (#8) */}
      {subMode === 's1' ? (
        <div className="desk-card rounded-2xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b" style={{ borderColor: 'var(--desk-border)' }}>
            <div>
              <h3 className="text-base font-bold">🔢 雅思 Section 1 魔鬼听写专项（人名拼读 / 邮编 / 电话 / 价格 / 日期）</h3>
              <p className="text-xs mt-0.5" style={{ color: 'var(--desk-muted)' }}>
                每次点击「换一组新题」随机生成真实考场级拼读与数字，专治 Section 1 细节丢分
              </p>
            </div>
            <button
              type="button"
              onClick={() => { setS1Items(generateIeltsS1Drill()); setS1Inputs({}); setS1Checked(false); }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-medium cursor-pointer"
              style={{ borderColor: 'var(--desk-border)', backgroundColor: 'var(--desk-card-soft)' }}
            >
              <Shuffle className="w-3.5 h-3.5" /> 换一组随机新题
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
            {s1Items.map((it) => {
              const val = (s1Inputs[it.id] || '').trim();
              const ok = s1Checked && val.replace(/\s+/g, '').toLowerCase() === it.answer.replace(/\s+/g, '').toLowerCase();
              const bad = s1Checked && !ok;
              return (
                <div key={it.id} className="p-3.5 rounded-xl border space-y-2.5" style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)' }}>
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-sm">{it.label}</span>
                    <button
                      type="button"
                      onClick={() => speakEnglishTTS(it.spoken, accent, rate)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl font-medium cursor-pointer"
                      style={{ backgroundColor: 'var(--desk-accent-soft)', color: 'var(--desk-accent-strong)' }}
                    >
                      <Volume2 className="w-3.5 h-3.5" /> 播放考官朗读
                    </button>
                  </div>
                  <input
                    type="text"
                    value={s1Inputs[it.id] || ''}
                    onChange={(e) => setS1Inputs((p) => ({ ...p, [it.id]: e.target.value }))}
                    placeholder={it.hint}
                    className="w-full px-3 py-2 rounded-xl border font-mono text-sm outline-none"
                    style={{
                      backgroundColor: ok ? '#e7f4e4' : bad ? '#fdecec' : 'var(--desk-card)',
                      borderColor: ok ? '#4b7339' : bad ? '#c55b5b' : 'var(--desk-border)',
                    }}
                  />
                  {s1Checked && (
                    <div className="font-semibold" style={{ color: ok ? '#3d6b2e' : '#b84242' }}>
                      {ok ? `✅ 完全正确：${it.answer}` : `❌ 正确答案：${it.answer}`}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          <div className="flex justify-end">
            <button
              type="button"
              onClick={async () => {
                setS1Checked(true);
                const right = s1Items.filter((it) => (s1Inputs[it.id] || '').replace(/\s+/g, '').toLowerCase() === it.answer.replace(/\s+/g, '').toLowerCase()).length;
                await api.logEnglishStudy({ minutes: 5, listening: true }).catch(() => {});
                onLogged?.();
                onNotify?.(`雅思 S1 专项核对：正确 ${right} / ${s1Items.length} 题`);
              }}
              className="px-4 py-2 rounded-xl text-xs font-semibold cursor-pointer"
              style={{ backgroundColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)' }}
            >
              核对全部答案并打卡
            </button>
          </div>
        </div>
      ) : subMode === 'local_sync' ? (
        /* Mode B: Local MP3 + LRC/SRT Sync Player with A-B Sentence Loop (#7) */
        <div className="desk-card rounded-2xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b" style={{ borderColor: 'var(--desk-border)' }}>
            <div>
              <h3 className="text-base font-bold">💿 本地真题 MP3 + LRC / SRT 同步精听（支持单句 A-B 循环与盲听遮罩）</h3>
              <p className="text-xs mt-0.5" style={{ color: 'var(--desk-muted)' }}>
                导入剑桥雅思或四六级真题 MP3 音频和对应的 .lrc / .srt 字幕，点任意一句立刻跳播或循环精听
              </p>
            </div>
            <div className="flex items-center gap-2 text-xs">
              <input
                ref={audioInputRef}
                type="file"
                accept="audio/*,.mp3,.wav,.m4a,.ogg"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (!f) return;
                  if (localAudioUrl) URL.revokeObjectURL(localAudioUrl);
                  setLocalAudioUrl(URL.createObjectURL(f));
                  setLocalAudioName(f.name);
                  onNotify?.(`已载入音频：${f.name}`);
                  e.target.value = '';
                }}
              />
              <input
                ref={subInputRef}
                type="file"
                accept=".lrc,.srt,.vtt,.txt"
                className="hidden"
                onChange={async (e) => {
                  const f = e.target.files?.[0];
                  if (!f) return;
                  const txt = await f.text();
                  const parsed = parseLrcOrSrt(txt);
                  setLocalCues(parsed);
                  setLoopCueIdx(-1);
                  onNotify?.(`已解析同步字幕 ${parsed.length} 句`);
                  e.target.value = '';
                }}
              />
              <button
                type="button"
                onClick={() => audioInputRef.current?.click()}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl font-semibold cursor-pointer"
                style={{ backgroundColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)' }}
              >
                <Upload className="w-3.5 h-3.5" /> 选择本地 MP3
              </button>
              <button
                type="button"
                onClick={() => subInputRef.current?.click()}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border cursor-pointer"
                style={{ borderColor: 'var(--desk-border)', backgroundColor: 'var(--desk-card-soft)' }}
              >
                <FileText className="w-3.5 h-3.5" /> 导入 .lrc / .srt 字幕
              </button>
              <button
                type="button"
                onClick={() => setBlindMask((v) => !v)}
                className="px-3 py-1.5 rounded-xl border cursor-pointer"
                style={blindMask ? { backgroundColor: 'var(--desk-accent-soft)', borderColor: 'var(--desk-accent)', color: 'var(--desk-accent-strong)' } : { borderColor: 'var(--desk-border)' }}
              >
                {blindMask ? '已开启盲听遮罩' : '盲听遮罩'}
              </button>
            </div>
          </div>

          {localAudioUrl ? (
            <div className="space-y-3">
              <div className="p-3 rounded-xl border flex flex-wrap items-center gap-3" style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)' }}>
                <span className="text-xs font-semibold truncate max-w-[260px]">🎵 {localAudioName}</span>
                <audio
                  ref={localAudioRef}
                  src={localAudioUrl}
                  controls
                  className="flex-1 h-9 min-w-[220px]"
                  onTimeUpdate={(e) => {
                    const t = e.currentTarget.currentTime || 0;
                    setLocalCurTime(t);
                    if (loopCueIdx >= 0 && localCues[loopCueIdx]) {
                      const c = localCues[loopCueIdx];
                      if (t >= c.end) {
                        e.currentTarget.currentTime = c.start;
                      }
                    }
                  }}
                />
                {loopCueIdx >= 0 && (
                  <button
                    type="button"
                    onClick={() => setLoopCueIdx(-1)}
                    className="px-2.5 py-1 rounded-lg text-xs font-semibold cursor-pointer"
                    style={{ backgroundColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)' }}
                  >
                    取消单句循环 (第 {loopCueIdx + 1} 句)
                  </button>
                )}
              </div>

              {localCues.length > 0 ? (
                <div className="max-h-[420px] overflow-y-auto desk-scrollbar space-y-1.5">
                  {localCues.map((c, idx) => {
                    const isCur = idx === activeLocalCueIdx;
                    const isLoop = idx === loopCueIdx;
                    return (
                      <div
                        key={idx}
                        onClick={() => {
                          if (localAudioRef.current) {
                            localAudioRef.current.currentTime = c.start;
                            localAudioRef.current.playbackRate = rate;
                            localAudioRef.current.play().catch(() => {});
                          }
                        }}
                        className="p-2.5 rounded-xl border flex items-center justify-between gap-3 cursor-pointer text-xs transition"
                        style={{
                          borderColor: isLoop || isCur ? 'var(--desk-accent)' : 'var(--desk-border)',
                          backgroundColor: isCur ? 'var(--desk-accent-soft)' : 'var(--desk-card-soft)',
                        }}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span className="font-mono text-[11px] opacity-65 shrink-0">
                            {String(Math.floor(c.start / 60)).padStart(2, '0')}:{String(Math.floor(c.start % 60)).padStart(2, '0')}
                          </span>
                          <span className={`text-sm leading-relaxed ${blindMask ? 'blur-sm hover:blur-none transition' : ''}`}>
                            {c.text}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setLoopCueIdx(isLoop ? -1 : idx);
                            if (!isLoop && localAudioRef.current) {
                              localAudioRef.current.currentTime = c.start;
                              localAudioRef.current.play().catch(() => {});
                            }
                          }}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border shrink-0 cursor-pointer"
                          style={isLoop ? { backgroundColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)', borderColor: 'var(--desk-accent)' } : { borderColor: 'var(--desk-border)' }}
                          title="单句 A-B 循环复读"
                        >
                          <Repeat className="w-3 h-3" /> {isLoop ? '循环中' : '单句循环'}
                        </button>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="py-10 text-center text-xs" style={{ color: 'var(--desk-muted)' }}>
                  已加载音频，可点击右上角「导入 .lrc / .srt 字幕」开启逐句高亮与单句 A-B 循环精听。
                </div>
              )}
            </div>
          ) : (
            <div className="py-14 text-center text-xs space-y-2" style={{ color: 'var(--desk-muted)' }}>
              <Headphones className="w-8 h-8 mx-auto opacity-45" />
              <div>点击右上角「选择本地 MP3」与「导入 .lrc / .srt 字幕」，即可在本地零流量精听剑桥雅思 / 四六级真题音频。</div>
            </div>
          )}
        </div>
      ) : (
        /* Mode C & D: Dictation + Shadowing OR Mock Choice Exam */
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="lg:col-span-4 desk-card rounded-2xl p-4 space-y-2.5">
            <div className="text-sm font-semibold">🎧 精选听力真题素材</div>
            <div className="space-y-1.5">
              {materials.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setSelectedId(m.id)}
                  className="w-full text-left p-2.5 rounded-xl border cursor-pointer transition"
                  style={{
                    borderColor: current?.id === m.id ? 'var(--desk-accent)' : 'var(--desk-border)',
                    backgroundColor: current?.id === m.id ? 'var(--desk-accent-soft)' : 'var(--desk-card-soft)',
                  }}
                >
                  <div className="flex items-center justify-between gap-2 text-xs font-semibold">
                    <span className="truncate">{m.title}</span>
                    <span className="px-1.5 py-0.5 rounded text-[10px] shrink-0" style={{ backgroundColor: 'var(--desk-card)', color: 'var(--desk-accent-strong)' }}>
                      {m.exam}
                    </span>
                  </div>
                  <div className="text-[11px] mt-1 line-clamp-2" style={{ color: 'var(--desk-muted)' }}>{m.summary}</div>
                </button>
              ))}
            </div>
          </div>

          <div className="lg:col-span-8 desk-card rounded-2xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b" style={{ borderColor: 'var(--desk-border)' }}>
              <div>
                <h3 className="text-base font-bold">{current?.title}</h3>
                <p className="text-xs mt-0.5" style={{ color: 'var(--desk-muted)' }}>
                  {subMode === 'mock' ? '盲听全文后完成下方考场选择题并交卷核对原文证据句' : '支持单句复读、听写填空核对与「🎙️ 影子跟读」录音回放对比'}
                </p>
              </div>
              <div className="flex items-center gap-1.5 text-xs">
                <button
                  type="button"
                  onClick={playFullPassage}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl font-semibold cursor-pointer"
                  style={{ backgroundColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)' }}
                >
                  <Play className="w-3.5 h-3.5 fill-current" /> 全文连播
                </button>
                <button
                  type="button"
                  onClick={() => { window.speechSynthesis?.cancel(); setActiveSentIdx(-1); }}
                  className="px-2.5 py-1.5 rounded-xl border cursor-pointer"
                  style={{ borderColor: 'var(--desk-border)' }}
                >
                  <Pause className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {subMode === 'mock' ? (
              /* Feature 10: Mock Choice Questions */
              <div className="space-y-4">
                {(current?.questions || []).map((q, qi) => {
                  const picked = mockAnswers[qi];
                  return (
                    <div key={qi} className="p-3.5 rounded-xl border space-y-2.5 text-xs" style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)' }}>
                      <div className="font-semibold text-sm">Q{qi + 1}. {q.q}</div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {q.options.map((opt, oi) => {
                          const letter = String.fromCharCode(65 + oi);
                          const isPicked = picked === letter;
                          const isRight = letter === q.answer;
                          let bg = 'var(--desk-card)';
                          let bd = 'var(--desk-border)';
                          if (mockSubmitted) {
                            if (isRight) { bg = '#e7f4e4'; bd = '#4b7339'; }
                            else if (isPicked) { bg = '#fdecec'; bd = '#c55b5b'; }
                          } else if (isPicked) {
                            bg = 'var(--desk-accent-soft)';
                            bd = 'var(--desk-accent)';
                          }
                          return (
                            <button
                              key={oi}
                              type="button"
                              disabled={mockSubmitted}
                              onClick={() => setMockAnswers((p) => ({ ...p, [qi]: letter }))}
                              className="text-left px-3 py-2 rounded-xl border cursor-pointer disabled:cursor-default"
                              style={{ backgroundColor: bg, borderColor: bd }}
                            >
                              {opt}
                            </button>
                          );
                        })}
                      </div>
                      {mockSubmitted && (
                        <div className="pt-2 border-t flex flex-wrap items-center justify-between gap-2" style={{ borderColor: 'var(--desk-border)' }}>
                          <span style={{ color: picked === q.answer ? '#3d6b2e' : '#b84242' }}>
                            {picked === q.answer ? '✅ 回答正确' : `❌ 正确答案：${q.answer}`} · {q.explanation}
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              setHighlightEvidenceIdx(q.evidenceIdx);
                              const sent = current?.sentences?.[q.evidenceIdx];
                              if (sent) speakEnglishTTS(sent.en, accent, rate);
                            }}
                            className="px-2 py-0.5 rounded-lg cursor-pointer"
                            style={{ backgroundColor: 'var(--desk-accent-soft)', color: 'var(--desk-accent-strong)' }}
                          >
                            🔊 重听原文证据句
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
                {highlightEvidenceIdx >= 0 && current?.sentences?.[highlightEvidenceIdx] && (
                  <div className="p-3 rounded-xl border text-xs space-y-1" style={{ backgroundColor: 'var(--desk-accent-soft)', borderColor: 'var(--desk-accent)' }}>
                    <div className="font-semibold" style={{ color: 'var(--desk-accent-strong)' }}>📍 原文定位（第 {highlightEvidenceIdx + 1} 句）：</div>
                    <div className="text-sm">{current.sentences[highlightEvidenceIdx].en}</div>
                    <div style={{ color: 'var(--desk-muted)' }}>{current.sentences[highlightEvidenceIdx].cn}</div>
                  </div>
                )}
                <div className="flex justify-end gap-2 text-xs">
                  {mockSubmitted && (
                    <button type="button" onClick={() => { setMockAnswers({}); setMockSubmitted(false); setHighlightEvidenceIdx(-1); }} className="px-3 py-1.5 rounded-xl border cursor-pointer" style={{ borderColor: 'var(--desk-border)' }}>
                      重新作答
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={mockSubmitted}
                    onClick={handleSubmitMock}
                    className="px-4 py-1.5 rounded-xl font-semibold cursor-pointer disabled:opacity-45"
                    style={{ backgroundColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)' }}
                  >
                    交卷判分并打卡
                  </button>
                </div>
              </div>
            ) : (
              /* Dictation + Feature 9 Shadowing */
              <>
                <div className="space-y-3">
                  {(current?.sentences || []).map((s, si) => (
                    <div
                      key={si}
                      className="p-3.5 rounded-xl border space-y-2 transition"
                      style={{
                        borderColor: activeSentIdx === si ? 'var(--desk-accent)' : 'var(--desk-border)',
                        backgroundColor: activeSentIdx === si ? 'var(--desk-accent-soft)' : 'var(--desk-card-soft)',
                      }}
                    >
                      <div className="flex items-start gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setActiveSentIdx(si);
                            speakEnglishTTS(s.en, accent, rate, () => setActiveSentIdx(-1));
                          }}
                          className="mt-0.5 p-1.5 rounded-lg border shrink-0 cursor-pointer hover:opacity-85"
                          style={{ backgroundColor: 'var(--desk-card)', borderColor: 'var(--desk-border)', color: 'var(--desk-accent-strong)' }}
                          title="单句复读"
                        >
                          <Volume2 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleToggleShadowRecord(si)}
                          className="mt-0.5 p-1.5 rounded-lg border shrink-0 cursor-pointer hover:opacity-85"
                          style={{
                            backgroundColor: recordingIdx === si ? '#fdecec' : 'var(--desk-card)',
                            borderColor: recordingIdx === si ? '#c55b5b' : 'var(--desk-border)',
                            color: recordingIdx === si ? '#a83838' : 'var(--desk-muted)',
                          }}
                          title={recordingIdx === si ? '点击停止跟读录音' : '影子跟读录音（对比原音）'}
                        >
                          {recordingIdx === si ? <MicOff className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />}
                        </button>
                        <div className="flex-1 text-sm leading-7">
                          {renderSentenceWithBlanks(s, si)}
                        </div>
                      </div>
                      {shadowRecordings[si] && (
                        <div className="pl-16 flex items-center gap-2 text-[11px]">
                          <span style={{ color: 'var(--desk-accent-strong)' }}>🎙️ 我的跟读：</span>
                          <audio src={shadowRecordings[si]} controls className="h-7 flex-1 max-w-[260px]" />
                        </div>
                      )}
                      {showCn && (
                        <div className="pl-16 text-xs" style={{ color: 'var(--desk-muted)' }}>{s.cn}</div>
                      )}
                    </div>
                  ))}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t text-xs" style={{ borderColor: 'var(--desk-border)' }}>
                  <div className="flex items-center gap-2">
                    <button type="button" onClick={() => setShowScript((v) => !v)} className="px-3 py-1.5 rounded-xl border cursor-pointer" style={{ borderColor: 'var(--desk-border)', backgroundColor: 'var(--desk-card-soft)' }}>
                      {showScript ? '切回听写填空' : '显示完整原文'}
                    </button>
                    <button type="button" onClick={() => setShowCn((v) => !v)} className="px-3 py-1.5 rounded-xl border cursor-pointer" style={{ borderColor: 'var(--desk-border)', backgroundColor: 'var(--desk-card-soft)' }}>
                      {showCn ? '隐藏译文' : '对照中文译文'}
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={handleCheckDictation}
                    className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-xl font-semibold cursor-pointer"
                    style={{ backgroundColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)' }}
                  >
                    <Check className="w-3.5 h-3.5" /> 核对拼写并打卡
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
