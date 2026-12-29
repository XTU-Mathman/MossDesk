# Changelog

All notable changes to **MossDesk** are documented in this file.

## [1.6.2] - 2026-12-29 — Tag Auto-Release CI (`electron-updater`) & Secondary Installer Slimming (−47.2 MB)

### 1. GitHub Actions Tag Auto-Release Workflow (`.github/workflows/release.yml`, `A2`)
- Added `.github/workflows/release.yml` triggered on `push: tags: ['v*']` (plus `workflow_dispatch`), validating tag/package version equality, running all 6 quality gates (`lint` / `typecheck` / `test:unit` / `test` / `build` / `test:e2e`), building Windows NSIS + Portable + `.blockmap` + `latest.yml`, and publishing them automatically to GitHub Releases via `softprops/action-gh-release@v2`.
- Standardized hyphenated artifact names (`nsis.artifactName: "MossDesk-Setup-${version}.${ext}"`, `portable.artifactName: "MossDesk-${version}.${ext}"`) so `latest.yml` (`url` / `path`) matches GitHub Release asset URLs byte-for-byte for `electron-updater`.

### 2. Secondary Installer Slimming (`A3`)
- Updated `server/routes/mobileLan.js` (`resolveMobileAsset`) to serve mobile PWA assets from Vite's built `dist/` first (falling back to `public/`), eliminating duplicate `public/**/*` (`25.41 MB` of audio) inside `app.asar`.
- Moved 9 frontend-only build dependencies (`dompurify`, `highlight.js`, `katex`, `lucide-react`, `marked`, `mermaid`, `pdfjs-dist`, `react`, `react-dom`) from `dependencies` to `devDependencies`, leaving only the 3 true runtime dependencies (`electron-updater`, `jszip`, `qrcode`).
- Optimized the 15 offline ambient MP3 files in `public/sounds/` to clean 96 kbps / 44.1 kHz (`25.41 MB → 13.76 MB`, −45.8%; already-optimal `cafe.mp3`, `chime-bowl.mp3`, `clock.mp3` kept untouched).
- **Measured reductions**: `app.asar` **`79.71 MB → 37.03 MB`** (−53.5%), `MossDesk-Setup.exe` **`173.3 MB → 126.1 MB`** (−47.2 MB / −27.2%, −99.4 MB vs `v1.3.1`), `MossDesk.exe` portable **`137.6 MB → 116.1 MB`** (−21.5 MB / −15.6%), and `electron-builder` time dropped `3m33s → 2m42s` (−24%).

### 3. Regression Guards (`scripts/unit.test.mjs`)
- Added a 6th unit test verifying `release.yml`, no duplicate `public/**/*` in `build.files`, minimal `dependencies`, hyphenated `artifactName`, and all 15 ambient MP3 files totaling `< 15 MB`.

## [1.6.1] - 2026-12-27 — Left Navigation Rail Toolbox Popover Cleanup (`2.1`)

### UI & Navigation Polish
- **Consolidated Left Icon Rail (`src/components/Sidebar.jsx`)**: Reduced the crowded 10-icon bottom utility stack down to **3 clear buttons** — Collapse/Expand Sidebar, **Toolbox** popover (`Boxes`), and Settings — removing duplicate Search and confusing twin Shield icons.
- **Floating Toolbox Popover**: Renders outside the scrollable rail (`fixed left-[60px] bottom-4`) so it is never clipped, displaying icons, clear Chinese titles, and concise descriptions for Global Tags, Academic Literature (Mini Zotero), AI Mistake Book, Data Health & 30-Day Trash, Achievements & Visual Report, Automation Workflows, Mobile LAN Sync (PWA), and Local Storage & Backup. Supports click-outside and `ESC` dismissal.
- **Updated Headless E2E Suite (`scripts/e2e-suite.mjs`)**: Verified Achievements and all 4 hub modals via the new Toolbox menu (`10/10` assertions passed, `0` errors).

## [1.6.0] - 2026-12-27 — Hybrid Vector RAG, Streaming AI Agent, LAN Mobile PWA, Auto-Updater, Route Decomposition & Installer Slimming

### 1. True Hybrid Vector RAG (`server/ai/embeddings.js`, `server/routes/semanticSearch.js`)
- Added `rag_embeddings` SQLite table with SHA-1 `content_hash` incremental indexing (`GET /api/search/semantic/stats`, `POST /api/search/semantic/index`).
- Supports OpenAI / SiliconFlow / DashScope / Ollama `/v1/embeddings` with pure-JS `cosineSimilarity` and **Reciprocal Rank Fusion (RRF)** blending BM25 + dense vector rankings (graceful offline BM25 fallback when unconfigured).
- Exported shared `runSemanticSearch()` core reused by both HTTP API and AI Agent tools; added RRF/`混合`/`向量` badges and vector index sync button in `SearchModal.jsx`, plus optional custom Embedding settings in `SettingsModal.jsx`.

### 2. Unified AI Streaming Layer & 7-Tool Workbench Agent (`server/ai/client.js`, `server/ai/agent.js`, `server/routes/aiAgent.js`)
- Added `streamChatCompletions()` (SSE token deltas + streamed `tool_calls` + `AbortSignal`) and client helper `src/utils/aiStream.js`.
- Added unified `POST /api/ai/stream` SSE endpoint supporting `mode: 'chat' | 'rag' | 'agent'`.
- Implemented 7 safe workbench tools (`search_knowledge`, `list_tasks`, `create_task`, `create_note`, `get_today_timeline`, `get_focus_stats`, `list_due_mistakes`) with a 4-round loop guard, graceful fallback for non-tool models, live execution status cards and stop button in `AiDrawer.jsx`, and auto-refresh on mutations.

### 3. Opt-in LAN Mobile Companion PWA (`server/routes/mobileLan.js`, `public/mobile.html`)
- Default-OFF dedicated companion HTTP listener (`0.0.0.0:<port>`, default `3848`) keeping the primary desktop backend strictly on `127.0.0.1`.
- Inline QR SVG pairing (`qrcode`), 6-digit PIN with rate limiting and constant-time comparison, encrypted `lan_token` bearer auth (revoked immediately on PIN reset), and installable PWA (`manifest.webmanifest`, `sw.js`).
- Mobile views for today's tasks (add/toggle), today's timetable/focus KPIs, and quick-capture memos saved directly to Knowledge Base「手机闪念」and synced `.md` files.

### 4. Backend Route Decomposition & Maintainability (`server/index.js` 3,219 → 558 lines)
- Extracted 5 major route modules (**24 modules total** in `server/routes/`): `books.js`, `courses.js`, `files.js`, `english.js`, and `focus.js` (with proper return propagation across all 79 `return sendJson(...)` and 105 early returns).
- Added shared validation/error helpers (`server/utils/httpHelpers.js`), expanded `tsconfig.json` `checkJs` coverage, and fixed `no-use-before-define` warnings in `GlobalTagsModal.jsx` and `CoursesView.jsx`.

### 5. `electron-updater` & Dramatic Installer Slimming (`electron/updater.mjs`, `package.json`)
- Integrated `electron-updater` with IPC bridge (`checkForUpdate`, `downloadUpdate`, `installUpdate`, `onUpdaterEvent`) and GitHub publish metadata, wired seamlessly into `SettingsModal.jsx`.
- Trimmed `electronLanguages` to `["zh-CN", "en-US"]` (**55 → 2** `.pak` files, **`48.82 MB → 1.14 MB`**) and excluded frontend-only bundled dependencies from `app.asar` (**`337.80 MB → 79.71 MB`**, −76.4%), cutting `MossDesk Setup.exe` by **~51.6 MB (−22.9%)** and `MossDesk.exe` portable by **~34.1 MB (−19.9%)**, with `dist:win` **31% faster**.

### 6. Automated Quality Gates (6 Layers)
- Added native `node --test` unit tests (`scripts/unit.test.mjs`) and legacy v1.0 SQLite migration idempotency test (`scripts/test-migrations.mjs`) via `npm run test:unit` (5/5), integrated into `.github/workflows/ci.yml`.
- Expanded API/Security/Agent/LAN regression suite (`scripts/test-suite.mjs`) to **13/13 suites** (fixed `timetable_entries` `title` column bug caught by Suite 13).
- Expanded headless Chromium E2E suite (`scripts/e2e-suite.mjs`) to **10/10 assertions** including real UI write-and-reload persistence journeys.

## [1.5.2] - 2026-12-26 — Security Hardening: Electron Sandbox Isolation, `safeStorage` Encryption, DOMPurify & CSP

### 1. Electron Window Isolation & Minimal Preload Bridge (`electron/main.mjs`, `electron/mini-preload.cjs`)
- Created `electron/mini-preload.cjs` exposing a minimal `window.miniFocus` bridge (`onState`, `sendAction` allowlisted to `toggle` / `close`).
- Removed `nodeIntegration: true` / `contextIsolation: false` from the always-on-top mini focus window; enabled `contextIsolation: true`, `nodeIntegration: false`, and `sandbox: true` across the main window, splash window, and mini focus widget.
- Added strict HTML escaping and CSP meta tags inside the splash/mini HTML templates, enforced directory boundary checks on `shell:reveal-file` and `shell:open-rel-file`, and added `will-navigate` handling to open external `http(s)` links in the system browser.

### 2. OS `safeStorage` API Key Encryption & Secret Redaction (`server/secrets.js`)
- Added `server/secrets.js` with `enc:safe:v1:<base64>` envelope encryption, automatic migration of legacy plaintext `ai_api_key` rows (`migratePlaintextSecrets`), HTTP response redaction (`sanitizeSettingsForClient`), and JSON backup export redaction (`redactSettingsRows`).
- Wired Electron `safeStorage` (Windows DPAPI / macOS Keychain) in `electron/main.mjs` before backend boot, with graceful degradation for standalone Node/CLI environments.
- Updated `PATCH /api/settings` to preserve existing keys when omitted/blank (plus explicit `clear_ai_api_key: true`), updated `POST /api/ai/test` to reuse the saved decrypted key when blank, and updated `SettingsModal.jsx` to show encryption status, masked hint, and a clear-key action.

### 3. `DOMPurify` HTML/SVG Sanitization & Strict CSP (`src/utils/sanitizeHtml.js`, `server/index.js`)
- Installed `dompurify` and created `src/utils/sanitizeHtml.js` (`sanitizeHtml` & `sanitizeSvg`) supporting KaTeX MathML/SVG and Mermaid diagrams while blocking `<script>`, `<iframe>`, `<object>`, `on*`, and unsafe URI schemes.
- Wired sanitization across `src/utils/renderMarkdown.js`, `src/components/BookReaderModal.jsx` (EPUB HTML), `src/components/CourseAiSuitePanel.jsx` (Mermaid SVG), and `src/components/FileVaultView.jsx` (code previews).
- Added strict HTTP security headers on production HTML/API responses (`Content-Security-Policy` with `script-src 'self'` and `object-src 'none'`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: SAMEORIGIN`, `Referrer-Policy: strict-origin-when-cross-origin`).

### 4. Security Regression Suite (`scripts/test-suite.mjs` Suite 12)
- Expanded `scripts/test-suite.mjs` from 11 to **12 suites**, verifying Electron isolation invariants, `safeStorage` round-trip encryption in SQLite, HTTP/export secret redaction, key preservation/clearing, and CSP headers.
- Included `server/secrets.js` in `tsconfig.json` `checkJs` checks.

## [1.5.1] - 2026-12-26 — ESLint & TypeScript `checkJs` Gates, Modular Backend Routes & Bug Fixes

### 1. Automated ESLint & React Hooks CI Gate (`eslint.config.js`, `.github/workflows/ci.yml`)
- Added ESLint flat config enforcing `no-undef` and `react-hooks/rules-of-hooks` as errors (`npm run lint`) and integrated it into GitHub Actions CI.
- **Real Bug Fixed (`src/components/EnglishPastPaperTrainer.jsx`)**: Removed a stray `q.type === 'fill'` JSX branch inside the passage word renderer that caused undefined reference errors (`q`, `picked`, `qi`, `ok`).

### 2. Progressive TypeScript `checkJs: true` Gate (`tsconfig.json`)
- Added `tsconfig.json` (`npm run typecheck`) with `checkJs: true` covering `src/api.js`, `src/constants.js`, `src/utils/mermaidLoader.js`, `src/utils/posterGenerator.js`, and all 12 `server/routes/*` modules, wired into CI.
- **Real Bug Fixed (`server/routes/mistakes.js`)**: Fixed `callChatCompletions` invocation signature mismatch in the AI variation generator so it properly loads `getSettingsMap(db)` and passes the structured options object.
- Added JSDoc type annotations across `src/api.js`, `src/constants.js`, `server/routes/achievements.js`, `server/bookText.js`, and `server/ai.js`.

### 3. Backend Route Decomposition (`server/index.js` 3,942 → 3,180 lines)
- Extracted 4 focused route modules out of `server/index.js`:
  - `server/routes/tasksGoals.js` — Task Sets, templates, goal snapshots, Tasks CRUD, batch actions, Goals
  - `server/routes/notes.js` — Knowledge Base Notes CRUD & disk `.md` sync
  - `server/routes/settingsBackup.js` — Settings, wallpaper management, backup snapshot & export
  - `server/routes/aiTranslate.js` — AI review/chat/breakdown/summarize, File AI suite, ZIP preview, 4-language AI polish translator

### 4. High-Cohesion Helper Extraction from Large Modules
- Extracted `server/ai/client.js` (`isLocalEndpoint`, `isAiConfigured`, `makeAiConfigError`, `callChatCompletions`, `testAiConnection`), replacing 9 duplicated manual `needsConfig` error blocks in `server/ai.js`.
- Extracted `src/components/reader/readerConstants.js` from `src/components/BookReaderModal.jsx`.
- Extracted `src/components/vault/vaultUtils.js` from `src/components/FileVaultView.jsx`.

## [1.5.0] - 2026-12-26 — Unified UI Design Kit, Keep-Alive LRU, KaTeX/PDF Memory Optimization, VirtualList & Perf Budgets

### 1. Unified Design Tokens & UI Component Kit (`src/components/ui/`)
- **Semantic Design Tokens & Shimmer Skeleton (`src/index.css`)**: Added `--ui-radius-*`, `--ui-motion-*`, `--ui-elev-modal`, and `.ui-skeleton` shimmer keyframes across all 7 skins.
- **Reusable Primitives (`src/components/ui/index.jsx`)**: Created `ModalShell`, `Button`, `Badge`, `SegmentedTabs`, `EmptyState`, `SkeletonList`, `SkeletonTabView`, and `VirtualList`, adopted across `HealthTrashModal`, `MistakesHubModal`, `GlobalTagsModal`, and `LiteratureModal`.

### 2. Skeleton Loading & Actionable Empty-State CTAs
- Upgraded `<Suspense>` fallback in `App.jsx` to `SkeletonTabView` and replaced plain loading spinners/empty text in the 4 hub modals with `SkeletonList` and actionable `EmptyState` CTAs.

### 3. Bounded Keep-Alive LRU Cache (`src/App.jsx`)
- Replaced unbounded `visitedTabs` retention with an ordered `tabLru` (`MAX_KEEP_ALIVE_TABS = 4`), keeping instant 0ms switching for hot tabs while automatically evicting older heavy tabs (video players, PDF readers, large trees) to cap long-session RAM usage.

### 4. KaTeX Font Stripping & Off-Screen PDF Canvas Reclamation
- **Zero Legacy KaTeX Fonts (`vite.config.js`)**: Added `stripLegacyKatexFonts()` plugin rewriting KaTeX CSS to `.woff2` only and removing 40 redundant `.woff`/`.ttf` font files (**saving ~798 KB** in `dist/assets/` and desktop installers; `katex-vendor.css` trimmed `30.25 kB` → `27.68 kB`).
- **Continuous Off-Screen PDF Canvas Cleanup (`src/components/PdfReaderView.jsx`)**: Upgraded `PdfPageCanvas` `IntersectionObserver` (`rootMargin: 900px`) to cancel pending renders, clear TextLayers, and zero canvas dimensions (`width = height = 0`) when scrolled far off-screen or unmounted, reclaiming GPU backing store memory.

### 5. Zero-Dependency Windowed `VirtualList` (`src/components/ui/VirtualList.jsx`)
- Implemented smooth `translate3d`-positioned list virtualization (with auto-fallback for small lists), wired into `HealthTrashModal` and `GlobalTagsModal` to sustain 60fps on large datasets.

### 6. E2E Startup Performance Telemetry & Bundle Budget Gate (`scripts/e2e-suite.mjs`)
- Added automated CI assertions enforcing `legacyKatex === 0`, `index <= 240 KB`, `markdown-vendor <= 220 KB`, and real headless Chromium navigation timing (`[PERF] index=182.5KB markdown=166KB legacyKatex=0 sidebar=2267ms dcl=84ms load=84ms`).

## [1.4.0] - 2026-12-26 — Global Tag Hub, Mini Zotero Literature Manager, AI Mistake Book & Health/30-Day Unified Trash

### 1. Global Unified Tag & Cross-Module Relation Hub (`GlobalTagsModal`)
- **Cross-Module Tag Aggregation (`server/routes/tags.js`)**: Added `GET /api/tags` and `GET /api/tags/items?tag=...` unifying tags across all **7 core modules** — File Vault files, Knowledge Base notes (including inline `#hashtags`), Tasks, Books & Book Notes, Online Courses & Notes, Literature items, and Smart Mistakes.
- **Unified Relationship Explorer (`src/components/GlobalTagsModal.jsx`)**: Left-hand filterable tag cloud paired with grouped cross-module cards supporting one-click jumping straight to any linked item.

### 2. Mini Zotero Academic Literature Manager (`LiteratureModal`)
- **Persistent Literature Library (`literature_items`, `server/routes/literature.js`)**: Added full CRUD, status workflow (`unread` / `reading` / `done`), local PDF linking, and `.bib` export (`GET /api/literature/export-bib`).
- **Auto Metadata Fetching via DOI / arXiv ID (`POST /api/literature/fetch`)**: Queries **CrossRef** and **arXiv** public APIs to pull titles, authors, years, venues, volumes/pages, abstracts, and BibTeX automatically.
- **Multi-Format Citation Export (`src/components/LiteratureModal.jsx`)**: One-click copy for **GB/T 7714**, **APA 7th**, and **BibTeX** citations plus direct jump to linked local PDF preview.

### 3. AI Mistake Book & Weakness Review Hub (`MistakesHubModal`)
- **Unified Spaced-Repetition Mistake Table (`smart_mistakes`, `server/routes/mistakes.js`)**: Aggregates manual entries, course mistakes (`course_mistakes`), and lapsed English vocabulary (`english_vocab.lapses > 0`) via one-click sync (`POST /api/mistakes/sync`).
- **SM-2 Review & Weakness Radar**: Tracks due-today queues, mastery status, and weighted weak-tag radar; supports 4-level SM-2 grading (`重来 / 模糊 / 掌握 / 秒懂`) via `POST /api/mistakes/:id/review`.
- **AI Variation Generator (`POST /api/mistakes/:id/ai-variation`)**: Generates targeted root-cause analysis and a practice variation question with Markdown + LaTeX rendering (plus automatic local self-check fallback when no API key is configured).

### 4. Data Health Check & Unified 30-Day Recycle Bin (`HealthTrashModal`)
- **30-Day Snapshot Trash (`trash_items`, `server/routes/healthTrash.js`)**: Integrated soft-delete retention & restore across **files, tasks, notes (auto re-synced to `.md` on disk), PDF annotations, literature items, and mistakes**, with `ConfirmModal` guard on all permanent deletions and emptying actions.
- **SQLite Diagnostics & One-Click Repair (`GET /api/health/check`, `POST /api/health/repair`)**: Computes health score (`0–100`), checks `PRAGMA integrity_check`, detects missing local file references and orphaned records across 5 child tables, lists Top 8 largest files, and performs one-click orphan cleanup, expired trash pruning, and `VACUUM` compaction.

### 5. Quality Verification & Navigation Polish
- Wired all 4 lazy-loaded modals into the adaptive scrollable left icon rail (`Sidebar.jsx`) and `Ctrl+K` command palette (`SearchModal.jsx`).
- Expanded `scripts/test-suite.mjs` to **11 suites** and `scripts/e2e-suite.mjs` to **7 assertions** (0 console/page errors).

## [1.3.1] - 2026-12-25 — Achievements & Visual Report Poster, On-Demand Mermaid Loading & E2E Automation

### 1. Learning Achievements & Monthly/Yearly Visual Report (`AchievementsReportModal`)
- **Cross-Module Aggregation Engine (`server/routes/achievements.js`)**: Added `GET /api/achievements/report?scope=month|year|all&year=YYYY&month=MM` aggregating local-timezone study activity across Focus Sessions, Tasks, Books & Book Notes, Online Courses, English Learning (vocab, essays, study logs), Knowledge Base Notes, Files, and PDF Annotations — returning KPIs, active/current/longest streaks, 24-hour golden focus window & persona, monthly/daily trend series, focus category breakdown, Level/XP progression, and **16 tiered achievement badges** (`bronze` / `silver` / `gold` / `legend`).
- **100% Offline Retina Canvas Poster Generator (`src/utils/posterGenerator.js`)**: Zero-dependency HTML5 `<canvas>` renderer generating crisp `1080 × 1820` PNG shareable growth posters with **3 visual themes** (`抹茶森系`, `暗夜星海`, `暖纸书卷`), optional custom signature, one-click PNG download, and clipboard image copy.
- **Accessible Entry Points**: Added a dedicated left-rail Trophy button (`Sidebar.jsx`), `Ctrl+K` quick command (`SearchModal.jsx`), and lazy-loaded `src/components/AchievementsReportModal.jsx`.

### 2. Frontend Bundle Optimization & Zero-Dependency Headless E2E Suite
- **True On-Demand Mermaid Dynamic Loading (`src/utils/mermaidLoader.js`)**: Replaced static `import mermaid from 'mermaid'` in `BookReaderModal.jsx` and `CourseAiSuitePanel.jsx` (and wired on-demand rendering into `FileVaultView.jsx`) so `mermaid`, `elk`, and `cytoscape` (~2 MB+ chunks) are **never downloaded unless a note or AI card actually contains Mermaid blocks**.
- **Clean Chunk Splitting & Smaller `renderMarkdown`**: Moved `WALLPAPER_PRESETS` to `src/constants.js` (eliminating Vite's `SettingsModal.jsx` mixed-import warning), switched `renderMarkdown.js` to `highlight.js/lib/core` with 16 registered languages (including `latex`), and added `manualChunks` in `vite.config.js` (`react-vendor`, `icons-vendor`, `katex-vendor`, `markdown-vendor`).
- **Expanded API Regression Suites (6 → 10) & Headless Chromium E2E (`scripts/e2e-suite.mjs`)**: Added Suites 7–10 to `scripts/test-suite.mjs` covering Timetable/Automation, Daily Timeline, PDF Annotations/Web Clipper SSRF/Semantic Search, and Achievements API; added zero-dependency Node 24 WebSocket + CDP headless browser E2E suite (`npm run test:e2e`) integrated into `.github/workflows/ci.yml` — asserting 0 console/page errors, all 8 tab navigations, **zero eager loading of mermaid/elk/cytoscape**, SearchModal dual-mode, 16 badges + `1080 × 1820` PNG poster generation, and DailyTimelineModal rendering.

## [1.3.0] - 2026-12-23 — Daily Timeline, PDF Highlighter & Annotations, Web Clipper & Local Semantic AI RAG

### 1. Daily Timeline & Panoramic Review (`DailyTimelineModal`)
- **Cross-Module Local-Timezone Aggregation (`server/routes/timeline.js`)**: Added `GET /api/timeline?date=YYYY-MM-DD` converting UTC ISO timestamps to local calendar dates (`toLocalDateStr()` / `extractHHMM()`), aggregating University Timetable classes, Pomodoro focus sessions, completed tasks, English learning logs/essays, Bookshelf & Course study logs/notes, and Knowledge Base notes into one chronological stream.
- **AI Daily Review & Knowledge Base Export**: Added `POST /api/timeline/ai-review` with structured AI reflection (and an automatic offline local fallback when no API key is configured) plus optional one-click save into the Knowledge Base (`每日复盘` category).
- **Quick Entry**: Added `src/components/DailyTimelineModal.jsx` (lazy-loaded in `App.jsx`), accessible directly from `AiReviewCard.jsx`「今日足迹」and the `Ctrl+K` command palette.

### 2. Native PDF Highlighter & Margin Annotations (`PdfAnnotatorPane`)
- **Persistent Annotation Storage (`server/db.js`, `server/routes/annotations.js`)**: Added the `file_annotations` SQLite table (`id, file_id, page_num, color, quote, note, rects_json, image_data, created_at`) with index `idx_file_annotations_file`, full CRUD endpoints (`GET/POST /api/files/:id/annotations`, `PATCH/DELETE /api/file-annotations/:id`), and global `ConfirmModal` delete protection in `src/api.js`.
- **Interactive Annotator Workspace (`src/components/PdfAnnotatorPane.jsx`)**: Built on top of `PdfReaderView.jsx` (`pdfjs-dist`) with a 4-color floating highlighter & margin note popover, region snip capture persistence, collapsible right-side annotations rail with jump-to-page, inline editing/deletion, and seamless toggle with the system PDF iframe.
- **One-Click Markdown Export**: Added `POST /api/files/:id/annotations/export-note` exporting all highlights and notes grouped by page into the Knowledge Base (`PDF批注` category).

### 3. One-Click Web Clipper (`WebClipperModal`)
- **Safe Server-Side Extractor (`server/routes/webClipper.js`)**: Added `POST /api/clip-url` with strict SSRF protection (blocking private/loopback IP ranges) and a zero-dependency `extractReadableMarkdown(html, baseUrl)` engine converting web articles into clean Markdown.
- **Flexible Destination & Quick Trigger (`src/components/WebClipperModal.jsx`)**: Saves clipped articles directly to Knowledge Base notes or File Vault `.md` files; accessible from the File Vault left pane「网页一键剪藏」button and `Ctrl+K`.

### 4. Local Semantic Search & Cross-Library AI RAG (`SearchModal`)
- **Bilingual Hybrid Retrieval Engine (`server/routes/semanticSearch.js`)**: Added `POST /api/search/semantic` featuring a Chinese/English tokenizer, academic synonym expansion, and BM25/TF-IDF chunk ranking across File Vault disk text (up to 300 KB per file), PDF annotations, Knowledge Base notes, Book notes, and Course notes.
- **Grounded AI RAG Answers with Citations**: Optional `withAiAnswer: true` generates answers grounded in top matching passages with clickable `[1]..[6]` citations (plus an offline extractive summary fallback).
- **Dual-Mode Search Modal (`src/components/SearchModal.jsx`)**: Upgraded `Ctrl+K` with a switcher between **极速检索 & 指令** and **跨库语义搜索 & AI 问答**, scope filtering, and direct jump to files, PDF pages, or notes — plus a quick「语义搜索」button in `FileVaultView.jsx`.

## [1.2.0] - 2026-12-21 — Standalone University Timetable, 14-Track Soundscapes & Local Automation Engine

### 1. Standalone University Timetable & Recurring Schedule Module (`TimetableView`)
- **Dedicated Left-Rail Module**: Added a brand-new standalone **大学课表 & 固定日程周视图** module (`src/components/TimetableView.jsx`, lazy-loaded + Keep-Alive) with SQLite `timetable_entries` persistence and full REST API (`server/routes/timetable.js`).
- **Interactive Weekly Grid (Mon–Sun × 12 Periods)**: Visual multi-period course blocks with color coding, course/meeting/study types, classroom & teacher labels, week range (`第 1–30 周`), All/Odd/Even week filtering, inactive-week dimming toggle, and click-any-slot quick add.
- **Semester & Custom Bell Schedule**: Configurable semester Week-1 Monday start date (auto-calculates current week number with Previous/Current/Next week navigation) and fully customizable 12-period start/end times.
- **Standard `.ics` / `.json` Import & Export**: Supports importing schedules exported from WakeUp, SuperCourse, or Google Calendar and exporting to standard `.ics` calendar files.
- **Exam Countdown Pinning & Sidebar Live "Next Class" Banner**: One-click pin exam dates to the left Sidebar countdown; Sidebar automatically shows a live **「正在上课 / 下一节课」** card with classroom and minutes remaining.

### 2. Expanded 14-Track Studio Ambient Soundscape Mixer
- **6 New MIT-Licensed Studio-Recorded Offline MP3s**: Added `thunder.mp3` (远方雷雨), `river.mp3` (溪流潺潺), `night.mp3` (深夜自习), `train.mp3` (列车铁轨), `clock.mp3` (书房钟摆), and `birds.mp3` (清晨鸟鸣) — expanding the offline multi-track mixer from 8 to **14 high-fidelity studio tracks**.
- **5 Curated One-Click Study Soundscape Presets**: Added `🌧️ 雨夜自习`, `🏛️ 静谧图书馆`, `🔥 壁炉冬夜`, `🚂 列车阅读`, and `🌲 林间溪流` presets with balanced per-track volume mixes.

### 3. Local Automation Workflow Engine (`AutomationModal`)
- **SQLite Rule Engine & Execution Logs (`server/routes/automation.js`)**: Added `automation_rules` & `automation_logs` tables, background 60-second heartbeat scheduler (`src/App.jsx`), and left-rail quick entry modal (`src/components/AutomationModal.jsx`).
- **4 Built-in Ready-to-Use Presets + Custom Rules**: Daily bedtime study review reminder, Sunday auto weekly report to Knowledge Base + database snapshot backup, daily morning overdue-task auto-rollover to today, and evening English vocab due reminder — plus custom daily/weekday/weekly rules with one-click **试运行 (Run Now)**, execution logs, and native desktop notifications.

## [1.1.0] - 2026-12-16 — 3-Level Nested Categories, Full-Text Reading Suite & 26 UX Polish Upgrades

### 1. Universal 3-Level Nested Categories & Organization
- **File Vault Full-Row Tree Groups (Up to 3 Levels)**: Replaced compact inline pills with full-width indented tree rows supporting expand/collapse, recursive file counts, inline child group creation (`+`), drag-and-drop file assignment onto any group level, and double-click / pencil inline renaming with automatic descendant & file path sync.
- **Tasks & Goals Nested Sub-Groups (Up to 3 Levels)**: Added one-click `+` sub-group creation directly on the 4 core module cards, parent sub-group selector in the task-set bar, hover `+` for level-2/level-3 nesting, and hierarchical task filtering & completion aggregation.
- **Bookshelf & Online Courses 3-Level Sub-Categories**: Upgraded both modules with 3-tier cascading category filter bars (Level 1 → Level 2 → Level 3 with quick `+ 新建子分类` buttons), indented full-row tree category managers, and drag-and-drop card-to-category reassignment.

### 2. Full-Text Document Preview & WPS-Style Reading Experience
- **Untruncated Full-Text Preview (`GET /api/files/:id/text`)**: Kept `/api/bootstrap` ultra-fast while loading complete disk text on demand (up to 10 MB with UTF-8/GBK auto-detection and client caching) for Markdown, LaTeX, plain text, and source code. Raised Office preview limits (`10,000` Word paragraphs, `5,000` CSV rows, `20` Excel sheets × `3,000` rows).
- **WPS-Style Always-Visible Draggable Scrollbar (`.doc-scrollbar`)**: Added a 13px tactile right-side scrollbar with dedicated track and 48px minimum thumb height across all document previews and the Knowledge Base Markdown reader.
- **Document Outline Sidebar (TOC)**: Auto-extracts `H1–H3` / Word headings into a collapsible right-side outline with smooth jump and active-section tracking.
- **In-Preview `Ctrl+F` Keyword Search**: Floating find bar with live match highlighting, match counter (`3/18`), and `↑ / ↓ / Enter` navigation.
- **Multi-File Preview Tabs**: Keeps up to 6 recently opened documents in a top tab strip for instant side-by-side switching.
- **Typography & Layout Controls**: Live `A- / A+` font size (`12–22px`), line-height cycling (`1.5 / 1.8 / 2.1`), centered vs. wide-screen toggle, plus floating bottom-right reading progress `%` and one-click `↑ 顶部 / ↓ 底部` buttons.
- **One-Click Code Block & LaTeX Formula Copy**: Injected copy buttons onto rendered `<pre><code>` blocks and enabled click-to-copy raw LaTeX source on all KaTeX formulas.
- **Text Selection Action Menu**: Highlighting any passage in preview pops up a floating menu for one-click **Ask AI**, **Save to Knowledge Base Note**, or **Copy**.

### 3. Universal Anti-Accidental-Delete Protection
- **Global Styled Confirm-Delete Modal (`ConfirmModal`)**: Intercepts all 25+ destructive API endpoints (`DELETE`, Recycle Bin empty, batch delete/trash) plus client-only deletions (custom groups, book/course categories, deadlines, file tags) with a theme-aware confirmation dialog supporting `Enter` / `Esc`.

### 4. Tasks, Bookshelf, Courses, Focus & English QoL Upgrades
- **Natural Language Task Parsing**: Quick Add Task automatically recognizes dates (`今天 / 明天 / 后天 / 下周三 / M月D日`), times (`19:00 / 晚上8点半`), and recurrence (`每天 / 工作日 / 每周三`) with live preview badges.
- **Task Inline Editing, Collapsible Done & 5s Undo**: Double-click any task title to edit inline, auto-collapse completed tasks into a clean `已完成 (N)` drawer, and undo completions/deletions within 5 seconds via the Dynamic Island toast.
- **Bookshelf & Courses Right-Click Context Menus & Quick-Resume Strips**: Right-click any book or course card for instant open, pin, category switch, edit, study plan, or remove; top quick-resume strips jump straight back to recent books/courses.
- **Draggable Floating Pomodoro Capsule + Soft Chime + `+5m` Extend + Task Link**: Toggleable translucent floating timer capsule across all tabs, gentle 3-note harmonic bell chime with mute toggle, one-click `+5 分钟继续` after finishing, and task-linked focus logging.
- **English Instant Word Lookup Popover**: Double-click or highlight any English word in reading, listening, writing, or past papers to look it up in the local 8,000+ vocab database, play human audio, and add to the vocab book in one click.
- **Global Shortcuts Cheat Sheet (`?`), Filter State Memory, Deadline Pinning & Empty-State CTAs**: Press `?` anywhere for the full keyboard shortcuts guide; `sessionStorage` remembers active filters across modules; Sidebar deadlines support pinning and ≤7-day urgency bars; empty groups/categories provide direct upload/import buttons.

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
