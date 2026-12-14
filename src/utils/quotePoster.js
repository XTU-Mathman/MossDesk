/**
 * High-DPI Canvas Poster Generator for Quote Excerpt Cards & Book Completion Reports.
 */
export const POSTER_THEMES = [
  {
    id: 'matcha',
    label: '森系抹茶',
    bg1: '#eef4e7',
    bg2: '#dfe9d5',
    cardBg: '#fcfdf9',
    text: '#263322',
    muted: '#61725c',
    accent: '#547f41',
    border: '#cad8be',
  },
  {
    id: 'paper',
    label: '暖茶羊皮',
    bg1: '#f6efe2',
    bg2: '#eadcc3',
    cardBg: '#fdfaf3',
    text: '#342718',
    muted: '#7a654b',
    accent: '#8c6239',
    border: '#dcc9aa',
  },
  {
    id: 'night',
    label: '深墨夜读',
    bg1: '#151c17',
    bg2: '#202c23',
    cardBg: '#1b241d',
    text: '#e6eee5',
    muted: '#94a696',
    accent: '#8ec07c',
    border: '#324436',
  },
  {
    id: 'minimal',
    label: '极简纯白',
    bg1: '#f5f6f7',
    bg2: '#eaedf0',
    cardBg: '#ffffff',
    text: '#1f2328',
    muted: '#656d76',
    accent: '#2c3e50',
    border: '#d8dee4',
  },
];

function wrapMixedText(ctx, text, maxWidth) {
  const paragraphs = String(text || '').replace(/\r\n?/g, '\n').split('\n');
  const lines = [];
  for (const para of paragraphs) {
    if (!para.trim()) {
      lines.push('');
      continue;
    }
    let cur = '';
    for (const ch of para) {
      const test = cur + ch;
      if (ctx.measureText(test).width > maxWidth && cur) {
        lines.push(cur);
        cur = ch;
      } else {
        cur = test;
      }
    }
    if (cur) lines.push(cur);
  }
  return lines;
}

function drawRoundedRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

export function renderQuotePosterDataUrl({
  quote = '',
  note = '',
  bookTitle = '未命名书籍',
  author = '',
  dateStr = new Date().toISOString().slice(0, 10),
  themeId = 'matcha',
}) {
  const theme = POSTER_THEMES.find((t) => t.id === themeId) || POSTER_THEMES[0];
  const dpr = 2;
  const W = 640;
  const pad = 42;
  const innerPad = 40;
  const contentW = W - (pad + innerPad) * 2;

  const measureCanvas = document.createElement('canvas');
  const mctx = measureCanvas.getContext('2d');
  mctx.font = '500 22px "Songti SC", "Noto Serif SC", "SimSun", Georgia, serif';
  const quoteLines = wrapMixedText(mctx, quote.slice(0, 420), contentW);

  mctx.font = '400 15px "PingFang SC", "Microsoft YaHei", sans-serif';
  const noteLines = note ? wrapMixedText(mctx, note.slice(0, 220), contentW - 18) : [];

  const quoteHeight = quoteLines.length * 36;
  const noteHeight = noteLines.length > 0 ? noteLines.length * 24 + 34 : 0;
  const H = Math.max(460, pad * 2 + innerPad * 2 + 175 + quoteHeight + noteHeight);

  const canvas = document.createElement('canvas');
  canvas.width = W * dpr;
  canvas.height = H * dpr;
  const ctx = canvas.getContext('2d');
  ctx.scale(dpr, dpr);

  // Outer gradient backdrop
  const grad = ctx.createLinearGradient(0, 0, W, H);
  grad.addColorStop(0, theme.bg1);
  grad.addColorStop(1, theme.bg2);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);

  // Inner editorial card
  const cardX = pad;
  const cardY = pad;
  const cardW = W - pad * 2;
  const cardH = H - pad * 2;
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.12)';
  ctx.shadowBlur = 24;
  ctx.shadowOffsetY = 8;
  drawRoundedRect(ctx, cardX, cardY, cardW, cardH, 20);
  ctx.fillStyle = theme.cardBg;
  ctx.fill();
  ctx.restore();

  drawRoundedRect(ctx, cardX, cardY, cardW, cardH, 20);
  ctx.strokeStyle = theme.border;
  ctx.lineWidth = 1.5;
  ctx.stroke();

  // Giant opening quotation mark
  let y = cardY + innerPad + 34;
  ctx.font = '700 62px Georgia, serif';
  ctx.fillStyle = theme.accent;
  ctx.globalAlpha = 0.28;
  ctx.fillText('“', cardX + innerPad - 6, y);
  ctx.globalAlpha = 1;

  // Quote body
  y += 22;
  ctx.font = '500 22px "Songti SC", "Noto Serif SC", "SimSun", Georgia, serif';
  ctx.fillStyle = theme.text;
  for (const line of quoteLines) {
    ctx.fillText(line, cardX + innerPad, y);
    y += 36;
  }

  // Optional personal reflection note
  if (noteLines.length > 0) {
    y += 10;
    const noteBoxH = noteLines.length * 24 + 20;
    ctx.fillStyle = theme.accent;
    ctx.fillRect(cardX + innerPad, y, 3, noteBoxH);
    ctx.font = '400 15px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.fillStyle = theme.muted;
    let ny = y + 20;
    for (const line of noteLines) {
      ctx.fillText(line, cardX + innerPad + 16, ny);
      ny += 24;
    }
    y += noteBoxH + 16;
  }

  // Footer divider & book citation
  const footerY = cardY + cardH - innerPad - 24;
  ctx.strokeStyle = theme.border;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(cardX + innerPad, footerY - 26);
  ctx.lineTo(cardX + cardW - innerPad, footerY - 26);
  ctx.stroke();

  ctx.font = '600 16px "Songti SC", "Noto Serif SC", serif';
  ctx.fillStyle = theme.text;
  ctx.fillText(`《${bookTitle}》${author ? ` · ${author}` : ''}`, cardX + innerPad, footerY + 2);

  ctx.font = '400 12px "PingFang SC", "Microsoft YaHei", sans-serif';
  ctx.fillStyle = theme.muted;
  ctx.fillText(`${dateStr}  |  MossDesk 书摘`, cardX + innerPad, footerY + 24);

  // Decorative seal badge on bottom right
  const sealW = 76;
  const sealH = 26;
  const sealX = cardX + cardW - innerPad - sealW;
  const sealY = footerY - 4;
  drawRoundedRect(ctx, sealX, sealY, sealW, sealH, 6);
  ctx.strokeStyle = theme.accent;
  ctx.lineWidth = 1.2;
  ctx.stroke();
  ctx.font = '600 11px "PingFang SC", sans-serif';
  ctx.fillStyle = theme.accent;
  ctx.textAlign = 'center';
  ctx.fillText('青苔书摘', sealX + sealW / 2, sealY + 17);
  ctx.textAlign = 'left';

  return canvas.toDataURL('image/png');
}

export function renderReadingReportDataUrl({
  book,
  notesCount = 0,
  bookmarksCount = 0,
  themeId = 'matcha',
}) {
  const theme = POSTER_THEMES.find((t) => t.id === themeId) || POSTER_THEMES[0];
  const dpr = 2;
  const W = 640;
  const H = 520;

  const canvas = document.createElement('canvas');
  canvas.width = W * dpr;
  canvas.height = H * dpr;
  const ctx = canvas.getContext('2d');
  ctx.scale(dpr, dpr);

  const grad = ctx.createLinearGradient(0, 0, W, H);
  grad.addColorStop(0, theme.bg1);
  grad.addColorStop(1, theme.bg2);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);

  const pad = 36;
  drawRoundedRect(ctx, pad, pad, W - pad * 2, H - pad * 2, 22);
  ctx.fillStyle = theme.cardBg;
  ctx.fill();
  ctx.strokeStyle = theme.border;
  ctx.lineWidth = 1.5;
  ctx.stroke();

  const isDone = book.status === 'finished' || (book.progress || 0) >= 99;
  ctx.textAlign = 'center';
  ctx.font = '600 14px "PingFang SC", sans-serif';
  ctx.fillStyle = theme.accent;
  ctx.fillText(isDone ? '🏆 MOSSDESK 完读成就战报' : '📖 MOSSDESK 阶段阅读战报', W / 2, pad + 52);

  ctx.font = '700 28px "Songti SC", "Noto Serif SC", serif';
  ctx.fillStyle = theme.text;
  ctx.fillText(`《${(book.title || '').slice(0, 22)}》`, W / 2, pad + 102);

  ctx.font = '400 14px "PingFang SC", sans-serif';
  ctx.fillStyle = theme.muted;
  ctx.fillText(`${book.author || '佚名'}  ·  ${book.category || '书籍'}`, W / 2, pad + 132);

  // 3 KPI stat boxes
  const stats = [
    { label: '阅读进度', val: `${book.progress || 0}%` },
    { label: '沉浸时长', val: `${((book.minutes || 0) / 60).toFixed(1)}h` },
    { label: '划线与书签', val: `${notesCount + bookmarksCount} 条` },
  ];
  const boxW = 152;
  const gap = 18;
  const startX = (W - (boxW * 3 + gap * 2)) / 2;
  const boxY = pad + 168;

  stats.forEach((st, i) => {
    const bx = startX + i * (boxW + gap);
    drawRoundedRect(ctx, bx, boxY, boxW, 92, 14);
    ctx.fillStyle = theme.bg1;
    ctx.fill();
    ctx.strokeStyle = theme.border;
    ctx.stroke();

    ctx.font = '700 26px "PingFang SC", sans-serif';
    ctx.fillStyle = theme.accent;
    ctx.fillText(st.val, bx + boxW / 2, boxY + 46);

    ctx.font = '400 12px "PingFang SC", sans-serif';
    ctx.fillStyle = theme.muted;
    ctx.fillText(st.label, bx + boxW / 2, boxY + 72);
  });

  // Rating stars & dates
  const stars = book.rating > 0 ? '★'.repeat(book.rating) + '☆'.repeat(5 - book.rating) : '尚未评分';
  ctx.font = '500 18px "PingFang SC", sans-serif';
  ctx.fillStyle = '#d49b35';
  ctx.fillText(stars, W / 2, boxY + 136);

  const created = (book.created_at || new Date().toISOString()).slice(0, 10);
  const lastRead = (book.last_read_at || book.updated_at || new Date().toISOString()).slice(0, 10);
  ctx.font = '400 13px "PingFang SC", sans-serif';
  ctx.fillStyle = theme.muted;
  ctx.fillText(`阅读足迹：${created}  →  ${lastRead}`, W / 2, boxY + 172);
  ctx.fillText('每一页认真读过的文字，都在悄悄塑造你的世界', W / 2, boxY + 206);

  ctx.textAlign = 'left';
  return canvas.toDataURL('image/png');
}
