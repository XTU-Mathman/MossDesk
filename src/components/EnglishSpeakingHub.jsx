import React, { useState } from 'react';
import { EnglishSpeakingPanel } from './EnglishLabPanels.jsx';
import { DynamicExam, StoryBank } from './EnglishSpeakingPro.jsx';

export function EnglishSpeakingHub({ cards, essays, onSaved, onNotify }) {
  const [view, setView] = useState('cards');
  const tabs = [
    ['cards', '🎙️ 题卡模考'],
    ['dynamic', '🎓 动态追问模考'],
    ['story', '📖 Part 2 故事素材本'],
  ];
  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2 text-xs">
        {tabs.map(([id, label]) => (
          <button key={id} type="button" onClick={() => setView(id)} className="px-3.5 py-1.5 rounded-xl font-semibold cursor-pointer"
            style={view === id ? { backgroundColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)' } : { backgroundColor: 'var(--desk-card)', border: '1px solid var(--desk-border)' }}>
            {label}
          </button>
        ))}
      </div>
      {view === 'cards' && <EnglishSpeakingPanel cards={cards} essays={essays} onSaved={onSaved} onNotify={onNotify} />}
      {view === 'dynamic' && <DynamicExam cards={cards} onSaved={onSaved} onNotify={onNotify} />}
      {view === 'story' && <StoryBank onNotify={onNotify} />}
    </div>
  );
}
