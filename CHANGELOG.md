# Changelog

All notable changes to **MossDesk** are documented in this file.

## [1.0.0] - 2026-12-16 — Official Desktop Release
### Desktop Packaging & Engineering
- **Windows One-Click Installer & Portable Build**: Added `electron-builder` NSIS installer (`.exe`) and portable build (`npm run dist:win`), custom 256×256 vector-style app icon (`build/icon.png` / `build/icon.ico`), and frosted startup Splash Screen.
- **System Tray & Native Notifications**: Added Windows System Tray with close-to-tray background persistence (keeps Pomodoro & scheduled reminders alive) and native desktop notifications.
- **In-App Update Checker & Diagnostics**: Added `/api/system/check-update` (GitHub Latest Release comparison), rolling daily automatic snapshots (14-day retention), structured `data/logs/mossdesk.log` with one-click diagnostic export, automated 6-suite regression tests (`npm test`), and GitHub Actions CI.

### Performance & Architecture
- **88.6% Smaller Initial Bundle**: Converted all heavy modules to `React.lazy` with background idle preloading (`418 kB` main bundle) and trimmed `highlight.js` to 14 core languages (`FileVaultView` shrunk from `905 kB` to `156 kB`).
- **Instant Keep-Alive Tab Switching**: Visited tabs stay mounted in memory for `<5ms` zero-refetch switching.
- **GPU & SQLite Tuning**: Reduced idle GPU overhead on Liquid Glass / wallpaper themes (`blur(10px)` + `contain: layout style`), tuned SQLite PRAGMAs (`WAL`, `synchronous=NORMAL`, `16MB` cache, `64MB mmap`), and capped `/api/bootstrap` text snippets.
- **Global ErrorBoundary**: Eliminates white-screen crashes with one-click view recovery and log export.

### Visual Polish (30 Aesthetic Upgrades) & Core Features
- **Visual Customization Studio**: Custom wallpaper upload & built-in gradients with live opacity/blur sliders, custom Accent Color Picker, 5 global font packs, 90%–110% UI scale, auto Day/Night skin switching, Windows/macOS window controls, Windows 11 Mica translucency, and customizable Homepage module presets.
- **Raycast-Style Command Palette (`Ctrl+K`)**: Full keyboard navigation (`↑↓ Enter Esc`) for fuzzy search + quick commands & skin switching.
- **Knowledge & File Vault Upgrades**: `/` Slash command menu in Markdown studio, `.zip` archive content preview, `Ctrl+V` clipboard paste upload, one-click send to Bookshelf / Online Courses, and multi-source AI RAG context toggles.
- **3-Step Onboarding Wizard**: Guided skin/font selection, scenario-based folder presets, and optional BYOK AI setup.

## [0.7.1] - 2026-12-15
- Swapped Sidebar Quick Add Task with Overview Today's To-Do Glance.
- Added 7-day daily study time bar chart + interactive category focus pie chart.
- Added daily classic poetry & inspirational quote push in Hero Banner.
- Added Homepage Quick Chinese ↔ English Translator and full 4-language (ZH-CN / EN / DE / ZH-TW) Translator with 4-style AI Polish in English Learning.
- Polished Monthly Heatmap full-height tiles and 3-row equal-height AI Review card.

## [0.7.0] - 2026-12-15
- Unified **Knowledge & File Vault Pro** single-screen 3-pane workspace with in-pane center preview (PDF, `.docx`, `.xlsx`, `.csv`, Image Lightbox, Code, Audio/Video), custom groups & folders, SHA-256 deduplication, storage analytics, Recycle Bin, single-file AI Q&A, AI auto-tagging/classification, and one-click AI extraction to Knowledge Base.

## [0.6.0] - 2026-12-15
- Unified **Tasks & Goals (OKR Hub)** single-screen view with 4 customizable modules, custom task sets & templates, multi-mode recurrence + 30-day streak matrix, 4-quadrant matrix, 7-day calendar, drag-and-drop, and 5-second Undo toast.

## [0.5.0] - 2026-12-14
- Added **Focus Studio (TomatoToDo)** with custom collections, habits/streaks, Electron mini floating timer, taskbar progress, 8 studio ambient sound mixer, 24h golden-time heatmap, diary wall, monthly heatmap, and AI focus coach.

## [0.4.0] - 2026-12-14
- Added **English Learning Center** (5,305 IELTS/CET-4/CET-6 words with cached human pronunciation, SM-2 spaced repetition, 151 past papers, listening/reading/writing/speaking AI labs) and 7 structurally distinct UI skins.

## [0.1.0 – 0.3.0] - 2026-12-13
- Initial local-first Electron + React + Node SQLite workbench, Daily News board, Bookshelf & Markdown/LaTeX/PDF/EPUB Reader with AI companion, and Online Courses player (local video + Bilibili multi-part).
