import React, { useState } from 'react';
import { Check, ChevronRight, Palette, Sparkles, Target } from 'lucide-react';
import { THEMES } from '../constants.js';

const SCENARIOS = [
  {
    id: 'grad',
    emoji: '🎓',
    title: '考研 / 留学备考',
    desc: '聚焦雅思/四六级刷题、专注自习与资料归纳',
    groups: ['真题试卷', '核心讲义', '复习笔记'],
  },
  {
    id: 'research',
    emoji: '🔬',
    title: '科研 / 读博写论文',
    desc: '聚焦 PDF 论文精读、LaTeX 公式笔记与 AI 文献问答',
    groups: ['顶会论文', '实验数据', '参考文献'],
  },
  {
    id: 'work',
    emoji: '💼',
    title: '职场 / 个人效率',
    desc: '聚焦 OKR 目标推进、每日要闻、方案文档与日程管理',
    groups: ['项目方案', '会议纪要', '素材归档'],
  },
];

export default function OnboardingModal({
  open,
  currentTheme = 'matcha',
  onSelectTheme,
  onComplete,
  onOpenAiSettings,
}) {
  const [step, setStep] = useState(1);
  const [pickedTheme, setPickedTheme] = useState(currentTheme);
  const [pickedFont, setPickedFont] = useState('system');
  const [pickedScenario, setPickedScenario] = useState('grad');

  if (!open) return null;

  const finish = async (openAi = false) => {
    const sc = SCENARIOS.find((s) => s.id === pickedScenario);
    await onComplete?.({
      theme: pickedTheme,
      font_family: pickedFont,
      file_groups_json: sc ? JSON.stringify(sc.groups) : undefined,
      onboarding_completed: '1',
    });
    if (openAi) onOpenAiSettings?.();
  };

  return (
    <div className="fixed inset-0 z-[90] flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
      <div className="desk-card w-full max-w-xl rounded-3xl p-6 space-y-5 shadow-2xl view-enter">
        {/* Progress Header */}
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="w-7 h-7 rounded-xl flex items-center justify-center font-bold text-sm" style={{ backgroundColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)' }}>
              M
            </span>
            <div>
              <div className="text-sm font-bold">欢迎来到 MossDesk 个人 AI 工作台</div>
              <div className="text-[11px]" style={{ color: 'var(--desk-muted)' }}>3 步完成个性化配置，所有数据 100% 存储在你的本地电脑</div>
            </div>
          </div>
          <div className="flex items-center gap-1.5">
            {[1, 2, 3].map((n) => (
              <span
                key={n}
                className="h-1.5 rounded-full transition-all"
                style={{
                  width: step === n ? '22px' : '8px',
                  backgroundColor: step >= n ? 'var(--desk-accent)' : 'var(--desk-border)',
                }}
              />
            ))}
          </div>
        </div>

        {/* Step 1: Skin & Font */}
        {step === 1 && (
          <div className="space-y-3 text-xs">
            <div className="font-semibold flex items-center gap-1.5">
              <Palette className="w-4 h-4" style={{ color: 'var(--desk-accent-strong)' }} />
              <span>第一步：挑选你喜欢的界面皮肤与字体风格</span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {THEMES.map((t) => {
                const active = pickedTheme === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => { setPickedTheme(t.id); onSelectTheme?.(t.id); }}
                    className="p-2.5 rounded-xl border text-left cursor-pointer transition space-y-1"
                    style={{
                      backgroundColor: active ? 'var(--desk-accent-soft)' : 'var(--desk-card-soft)',
                      borderColor: active ? 'var(--desk-accent)' : 'var(--desk-border)',
                    }}
                  >
                    <div className="flex items-center justify-between">
                      <span className="w-3.5 h-3.5 rounded-full border border-black/15" style={{ backgroundColor: t.dot }} />
                      {active && <Check className="w-3.5 h-3.5" style={{ color: 'var(--desk-accent-strong)' }} />}
                    </div>
                    <div className="font-semibold">{t.label}</div>
                    <div className="text-[10px] opacity-70 truncate">{t.desc}</div>
                  </button>
                );
              })}
            </div>
            <div className="flex items-center gap-1.5 pt-1">
              <span className="text-[11px]" style={{ color: 'var(--desk-muted)' }}>字体：</span>
              {[
                { id: 'system', label: '现代无衬线' },
                { id: 'kai', label: '书卷文楷' },
                { id: 'serif', label: '文艺宋体' },
              ].map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setPickedFont(f.id)}
                  className="px-2.5 py-1 rounded-lg border text-[11px] cursor-pointer"
                  style={
                    pickedFont === f.id
                      ? { backgroundColor: 'var(--desk-accent)', borderColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)', fontWeight: 600 }
                      : { backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)' }
                  }
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Step 2: Usage Scenario */}
        {step === 2 && (
          <div className="space-y-3 text-xs">
            <div className="font-semibold flex items-center gap-1.5">
              <Target className="w-4 h-4" style={{ color: 'var(--desk-accent-strong)' }} />
              <span>第二步：选择你的核心使用场景（自动定制资料分组）</span>
            </div>
            <div className="space-y-2">
              {SCENARIOS.map((sc) => {
                const active = pickedScenario === sc.id;
                return (
                  <button
                    key={sc.id}
                    type="button"
                    onClick={() => setPickedScenario(sc.id)}
                    className="w-full p-3 rounded-2xl border text-left cursor-pointer transition flex items-start gap-3"
                    style={{
                      backgroundColor: active ? 'var(--desk-accent-soft)' : 'var(--desk-card-soft)',
                      borderColor: active ? 'var(--desk-accent)' : 'var(--desk-border)',
                    }}
                  >
                    <span className="text-xl mt-0.5">{sc.emoji}</span>
                    <div className="flex-1 min-w-0">
                      <div className="font-bold text-xs">{sc.title}</div>
                      <div className="text-[11px] mt-0.5" style={{ color: 'var(--desk-muted)' }}>{sc.desc}</div>
                      <div className="flex gap-1 mt-1.5">
                        {sc.groups.map((g) => (
                          <span key={g} className="px-1.5 py-0.5 rounded-md text-[10px] border" style={{ borderColor: 'var(--desk-border)', backgroundColor: 'var(--desk-card)' }}>
                            {g}
                          </span>
                        ))}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Step 3: AI Optional Setup */}
        {step === 3 && (
          <div className="space-y-3 text-xs">
            <div className="font-semibold flex items-center gap-1.5">
              <Sparkles className="w-4 h-4" style={{ color: 'var(--desk-accent-strong)' }} />
              <span>第三步：连接你的 AI 大模型（完全可选）</span>
            </div>
            <div className="p-4 rounded-2xl border space-y-2 leading-relaxed" style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)' }}>
              <div>MossDesk 支持 <strong>DeepSeek / 通义千问 / Gemini / Kimi / 本地 Ollama</strong> 等任意 OpenAI 兼容接口：</div>
              <ul className="list-disc pl-4 space-y-1 text-[11px]" style={{ color: 'var(--desk-muted)' }}>
                <li>配置后解锁：单文件 AI 深度问答、阅读器伴读、英语作文精批、四语 AI 润色、AI 任务拆解与周复盘；</li>
                <li><strong>不配置也完全可用</strong>：内置本地统计复盘、本地文档检索、本地词库与国内直连四语翻译。</li>
              </ul>
            </div>
          </div>
        )}

        {/* Footer Buttons */}
        <div className="flex items-center justify-between pt-2 border-t text-xs" style={{ borderColor: 'var(--desk-border)' }}>
          <button
            type="button"
            onClick={() => (step > 1 ? setStep(step - 1) : finish(false))}
            className="px-3 py-1.5 rounded-xl border cursor-pointer"
            style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)', color: 'var(--desk-muted)' }}
          >
            {step > 1 ? '上一步' : '跳过引导'}
          </button>
          <div className="flex items-center gap-2">
            {step < 3 ? (
              <button
                type="button"
                onClick={() => setStep(step + 1)}
                className="inline-flex items-center gap-1 px-4 py-1.5 rounded-xl font-semibold cursor-pointer"
                style={{ backgroundColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)' }}
              >
                下一步 <ChevronRight className="w-3.5 h-3.5" />
              </button>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => finish(true)}
                  className="px-3.5 py-1.5 rounded-xl border font-semibold cursor-pointer"
                  style={{ backgroundColor: 'var(--desk-accent-soft)', borderColor: 'var(--desk-accent)', color: 'var(--desk-accent-strong)' }}
                >
                  去配置 AI Key
                </button>
                <button
                  type="button"
                  onClick={() => finish(false)}
                  className="px-4 py-1.5 rounded-xl font-semibold cursor-pointer"
                  style={{ backgroundColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)' }}
                >
                  直接开始使用
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
