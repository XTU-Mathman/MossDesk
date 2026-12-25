export const POSTER_THEMES = [
  {
    id: 'matcha',
    label: '抹茶森系',
    bgTop: '#f3f8ef',
    bgBottom: '#dfeed6',
    cardBg: 'rgba(255,255,255,0.88)',
    cardBorder: 'rgba(94,139,73,0.18)',
    text: '#1f2e1a',
    muted: '#5c6e55',
    accent: '#5e8b49',
    accentSoft: 'rgba(94,139,73,0.14)',
    barBg: 'rgba(94,139,73,0.12)',
    badgeBg: 'rgba(94,139,73,0.12)',
    pillText: '#ffffff',
  },
  {
    id: 'midnight',
    label: '暗夜星海',
    bgTop: '#0f172a',
    bgBottom: '#1e1b4b',
    cardBg: 'rgba(30,41,59,0.78)',
    cardBorder: 'rgba(129,140,248,0.28)',
    text: '#f1f5f9',
    muted: '#94a3b8',
    accent: '#818cf8',
    accentSoft: 'rgba(129,140,248,0.18)',
    barBg: 'rgba(148,163,184,0.16)',
    badgeBg: 'rgba(99,102,241,0.2)',
    pillText: '#0f172a',
  },
  {
    id: 'paper',
    label: '暖纸书卷',
    bgTop: '#fbf6ec',
    bgBottom: '#f1e4cc',
    cardBg: 'rgba(255,252,245,0.9)',
    cardBorder: 'rgba(140,109,70,0.2)',
    text: '#2d2418',
    muted: '#73604a',
    accent: '#9a6324',
    accentSoft: 'rgba(154,99,36,0.14)',
    barBg: 'rgba(140,109,70,0.13)',
    badgeBg: 'rgba(154,99,36,0.12)',
    pillText: '#ffffff',
  },
];

function roundRect(ctx, x, y, w, h, r) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

function drawCard(ctx, x, y, w, h, r, theme) {
  ctx.save();
  roundRect(ctx, x, y, w, h, r);
  ctx.fillStyle = theme.cardBg;
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = theme.cardBorder;
  ctx.stroke();
  ctx.restore();
}

function fitText(ctx, text, maxWidth) {
  const s = String(text || '');
  if (ctx.measureText(s).width <= maxWidth) return s;
  let out = s;
  while (out.length > 1 && ctx.measureText(`${out}…`).width > maxWidth) {
    out = out.slice(0, -1);
  }
  return `${out}…`;
}

export function generateReportPosterDataUrl(report, { themeId = 'matcha', signature = '' } = {}) {
  if (!report) return '';
  const theme = POSTER_THEMES.find((t) => t.id === themeId) || POSTER_THEMES[0];
  const W = 1080;
  const H = 1820;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  const fontStack = '"Microsoft YaHei", "PingFang SC", "Hiragino Sans GB", system-ui, sans-serif';

  // Background gradient
  const grad = ctx.createLinearGradient(0, 0, W, H);
  grad.addColorStop(0, theme.bgTop);
  grad.addColorStop(1, theme.bgBottom);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);

  // Subtle decorative glow orbs
  ctx.save();
  ctx.globalAlpha = 0.16;
  ctx.fillStyle = theme.accent;
  ctx.beginPath();
  ctx.arc(920, 140, 260, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(140, 1680, 280, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  const pad = 64;
  const innerW = W - pad * 2;
  let y = 72;

  // Header brand & period badge
  ctx.save();
  roundRect(ctx, pad, y, 250, 48, 24);
  ctx.fillStyle = theme.accentSoft;
  ctx.fill();
  ctx.fillStyle = theme.accent;
  ctx.font = `700 22px ${fontStack}`;
  ctx.textBaseline = 'middle';
  ctx.fillText('🌿  MossDesk Report', pad + 24, y + 24);

  const lvl = report.level || {};
  const lvlText = `Lv.${lvl.level || 1} · ${lvl.rankTitle || '探索者'}`;
  ctx.font = `700 22px ${fontStack}`;
  const pillW = Math.min(340, ctx.measureText(lvlText).width + 48);
  roundRect(ctx, W - pad - pillW, y, pillW, 48, 24);
  ctx.fillStyle = theme.accent;
  ctx.fill();
  ctx.fillStyle = theme.pillText;
  ctx.textAlign = 'center';
  ctx.fillText(fitText(ctx, lvlText, pillW - 24), W - pad - pillW / 2, y + 24);
  ctx.textAlign = 'left';
  ctx.restore();

  y += 88;
  ctx.fillStyle = theme.text;
  ctx.font = `800 58px ${fontStack}`;
  ctx.textBaseline = 'top';
  ctx.fillText(`${report.periodLabel || '年度'}学习成长报告`, pad, y);

  y += 78;
  const sig = (signature || '').trim() || '把时间花在值得长期复利的事情上';
  ctx.fillStyle = theme.muted;
  ctx.font = `500 26px ${fontStack}`;
  ctx.fillText(fitText(ctx, sig, innerW), pad, y);

  y += 66;
  // 6-tile KPI Grid (3 cols x 2 rows)
  const s = report.summary || {};
  const kpis = [
    { label: '总学习时长', value: `${s.totalStudyHours || 0}h`, sub: `活跃 ${s.activeDays || 0} 天` },
    { label: '番茄专注', value: `${Math.round((s.focusMinutes || 0) / 6) / 10}h`, sub: `${s.focusSessions || 0} 个专注段` },
    { label: '完成任务', value: `${s.tasksDone || 0}`, sub: `含 P0 核心 ${s.p0Done || 0} 项` },
    { label: '背词复习', value: `${s.wordsReviewed || 0}`, sub: `已掌握 ${s.wordsMastered || 0} 词` },
    { label: '最长连击', value: `${s.longestStreak || 0}天`, sub: `当前连击 ${s.currentStreak || 0} 天` },
    { label: '书籍与笔记', value: `${s.notesCount || 0}`, sub: `完结 ${s.booksFinished || 0} 本 · 批注 ${s.annotationsCount || 0}` },
  ];
  const gap = 22;
  const tileW = (innerW - gap * 2) / 3;
  const tileH = 156;
  kpis.forEach((k, idx) => {
    const col = idx % 3;
    const row = Math.floor(idx / 3);
    const tx = pad + col * (tileW + gap);
    const ty = y + row * (tileH + gap);
    drawCard(ctx, tx, ty, tileW, tileH, 28, theme);
    ctx.fillStyle = theme.muted;
    ctx.font = `600 21px ${fontStack}`;
    ctx.fillText(k.label, tx + 26, ty + 28);
    ctx.fillStyle = theme.accent;
    ctx.font = `800 48px ${fontStack}`;
    ctx.fillText(k.value, tx + 26, ty + 62);
    ctx.fillStyle = theme.muted;
    ctx.font = `500 18px ${fontStack}`;
    ctx.fillText(fitText(ctx, k.sub, tileW - 52), tx + 26, ty + 118);
  });

  y += tileH * 2 + gap + 36;

  // Golden Window & Persona Card
  const gw = report.goldenWindow || {};
  drawCard(ctx, pad, y, innerW, 250, 30, theme);
  ctx.fillStyle = theme.text;
  ctx.font = `700 26px ${fontStack}`;
  ctx.fillText(`${gw.personaEmoji || '✨'}  学习者画像：${gw.personaTitle || '蓄势待发探索者'}`, pad + 32, y + 30);
  ctx.fillStyle = theme.muted;
  ctx.font = `500 20px ${fontStack}`;
  ctx.fillText(fitText(ctx, `黄金高效时段 ${gw.rangeLabel || '暂无数据'}  ·  ${gw.personaDesc || ''}`, innerW - 64), pad + 32, y + 72);

  // 24-hour mini bars
  const hours = Array.isArray(report.hourlyMinutes) ? report.hourlyMinutes : Array(24).fill(0);
  const maxH = Math.max(1, ...hours);
  const chartX = pad + 32;
  const chartY = y + 118;
  const chartW = innerW - 64;
  const chartH = 88;
  const bw = (chartW - 23 * 6) / 24;
  hours.forEach((val, h) => {
    const bh = Math.max(6, Math.round((val / maxH) * chartH));
    const bx = chartX + h * (bw + 6);
    const by = chartY + chartH - bh;
    roundRect(ctx, bx, by, bw, bh, 5);
    ctx.fillStyle = h === gw.peakHour && val > 0 ? theme.accent : (val > 0 ? theme.accentSoft : theme.barBg);
    ctx.fill();
    if (h % 4 === 0) {
      ctx.fillStyle = theme.muted;
      ctx.font = `500 15px ${fontStack}`;
      ctx.textAlign = 'center';
      ctx.fillText(`${h}`, bx + bw / 2, chartY + chartH + 10);
      ctx.textAlign = 'left';
    }
  });

  y += 286;

  // Trend chart card
  const trend = Array.isArray(report.trend) ? report.trend : [];
  drawCard(ctx, pad, y, innerW, 300, 30, theme);
  ctx.fillStyle = theme.text;
  ctx.font = `700 26px ${fontStack}`;
  ctx.fillText(report.scope === 'month' ? '每日学习时长趋势' : '月度学习时长趋势', pad + 32, y + 28);
  const maxT = Math.max(1, ...trend.map((t) => t.minutes || 0));
  const tX = pad + 32;
  const tY = y + 84;
  const tW = innerW - 64;
  const tH = 158;
  const tGap = trend.length > 15 ? 5 : 14;
  const tBarW = trend.length > 0 ? (tW - (trend.length - 1) * tGap) / trend.length : 12;
  trend.forEach((pt, idx) => {
    const bh = Math.max(6, Math.round(((pt.minutes || 0) / maxT) * tH));
    const bx = tX + idx * (tBarW + tGap);
    const by = tY + tH - bh;
    roundRect(ctx, bx, by, tBarW, bh, 6);
    ctx.fillStyle = pt.minutes > 0 ? theme.accent : theme.barBg;
    ctx.fill();
    const showLbl = trend.length <= 12 || idx === 0 || (idx + 1) % 5 === 0 || idx === trend.length - 1;
    if (showLbl) {
      ctx.fillStyle = theme.muted;
      ctx.font = `500 ${trend.length > 15 ? 14 : 18}px ${fontStack}`;
      ctx.textAlign = 'center';
      ctx.fillText(pt.label, bx + tBarW / 2, tY + tH + 12);
      ctx.textAlign = 'left';
    }
  });

  y += 336;

  // Two side-by-side cards: Focus Breakdown (left) + Unlocked Badges (right)
  const halfW = (innerW - 24) / 2;
  drawCard(ctx, pad, y, halfW, 330, 30, theme);
  ctx.fillStyle = theme.text;
  ctx.font = `700 24px ${fontStack}`;
  ctx.fillText('专注方向分布', pad + 28, y + 26);
  const tags = (report.tagBreakdown || []).slice(0, 5);
  if (!tags.length) {
    ctx.fillStyle = theme.muted;
    ctx.font = `500 20px ${fontStack}`;
    ctx.fillText('暂无专注分类记录', pad + 28, y + 140);
  } else {
    tags.forEach((item, idx) => {
      const ry = y + 82 + idx * 46;
      ctx.fillStyle = theme.text;
      ctx.font = `600 19px ${fontStack}`;
      ctx.fillText(fitText(ctx, item.tag, 180), pad + 28, ry);
      ctx.fillStyle = theme.muted;
      ctx.textAlign = 'right';
      ctx.fillText(`${item.pct}%`, pad + halfW - 28, ry);
      ctx.textAlign = 'left';
      roundRect(ctx, pad + 28, ry + 26, halfW - 56, 10, 5);
      ctx.fillStyle = theme.barBg;
      ctx.fill();
      const fw = Math.max(10, Math.round(((halfW - 56) * Math.max(4, item.pct)) / 100));
      roundRect(ctx, pad + 28, ry + 26, fw, 10, 5);
      ctx.fillStyle = theme.accent;
      ctx.fill();
    });
  }

  const rightX = pad + halfW + 24;
  drawCard(ctx, rightX, y, halfW, 330, 30, theme);
  ctx.fillStyle = theme.text;
  ctx.font = `700 24px ${fontStack}`;
  ctx.fillText(`已解锁勋章 (${lvl.unlockedCount || 0}/${lvl.totalBadges || 16})`, rightX + 28, y + 26);
  const unlocked = (report.badges || []).filter((b) => b.unlocked).slice(0, 6);
  const displayBadges = unlocked.length ? unlocked : (report.badges || []).slice(0, 6);
  const bGap = 12;
  const bW = (halfW - 56 - bGap) / 2;
  const bH = 66;
  displayBadges.forEach((b, idx) => {
    const col = idx % 2;
    const row = Math.floor(idx / 2);
    const bx = rightX + 28 + col * (bW + bGap);
    const by = y + 80 + row * (bH + bGap);
    roundRect(ctx, bx, by, bW, bH, 16);
    ctx.fillStyle = b.unlocked ? theme.badgeBg : theme.barBg;
    ctx.fill();
    ctx.font = `26px ${fontStack}`;
    ctx.fillText(b.icon || '🏅', bx + 12, by + 20);
    ctx.fillStyle = b.unlocked ? theme.text : theme.muted;
    ctx.font = `700 17px ${fontStack}`;
    ctx.fillText(fitText(ctx, b.title, bW - 60), bx + 48, by + 16);
    ctx.fillStyle = theme.muted;
    ctx.font = `500 14px ${fontStack}`;
    ctx.fillText(b.unlocked ? '已达成' : `${b.progress}%`, bx + 48, by + 40);
  });

  // Footer
  const footerY = H - 78;
  ctx.fillStyle = theme.muted;
  ctx.font = `600 20px ${fontStack}`;
  ctx.fillText('MossDesk · 本地优先个人 AI 桌面工作台', pad, footerY);
  ctx.textAlign = 'right';
  const genDate = new Date().toISOString().slice(0, 10);
  ctx.fillText(`生成于 ${genDate}`, W - pad, footerY);
  ctx.textAlign = 'left';

  return canvas.toDataURL('image/png');
}
