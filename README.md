# MossDesk v1.6.2 — 本地优先 · 高颜值个人 AI 学习与科研桌面工作台

> **100% 本地数据主权 · 零强制云订阅 · 自带 AI Key（BYOK）· 开箱即用的全链路个人成长操作系统**

[![Version](https://img.shields.io/badge/version-v1.6.2-5e8b49?style=flat-square)](https://github.com/XTU-Mathman/MossDesk/releases/tag/v1.6.2)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue?style=flat-square)](./LICENSE)
[![Electron](https://img.shields.io/badge/Electron-45-47848F?style=flat-square&logo=electron&logoColor=white)](https://www.electronjs.org/)
[![React](https://img.shields.io/badge/React-19-61DAFB?style=flat-square&logo=react&logoColor=black)](https://react.dev/)
[![SQLite](https://img.shields.io/badge/Storage-Local%20SQLite-003B57?style=flat-square&logo=sqlite&logoColor=white)](https://nodejs.org/api/sqlite.html)

**MossDesk** 是一款专为**大学生、考研/雅思四六级备考者、科研人员与高效率知识工作者**打造的本地优先桌面工作台。不同于需要折腾数十个插件的空白笔记工具，MossDesk 原生打通了 **主页仪表盘、任务与 OKR、大学课表、番茄专注自习室、私人书库阅读器、在线课程（B站/本地视频）、英语备考与四语翻译、资料与 Markdown/LaTeX 知识库** 八大核心闭环，并内置每日时间轴全景复盘、PDF 原生荧光笔批注、网页一键剪藏、本地自动化引擎与跨库语义 AI RAG 问答。

---

## ✨ 核心特性一览

### 🏠 1. 单屏工作台主页与数据可视化
- **顶部经典诗词与励志名句**：每日自动推送，支持点击换一句或自定义固定座右铭；内置 4 项动态跳动 KPI 指标。
- **每日要闻聚合**：自动提取「中国 / 国际 / AI 圈」三方向头条，支持一键转为今日待办。
- **实时学习统计**：近 7 天学习时长渐变柱状图（含 `60m` 目标虚线与达标星标）+ 各项专注占比交互式 SVG 环形饼图 + 紧凑满格月执行热力图。
- **主页快捷中英互译 & AI 智能复盘**：左下角内置免配置中英互译；右下角三段式 AI 周复盘（未配置 API Key 时自动启用本地统计引擎），支持一键打开 **每日时间轴全景复盘（今日足迹）** 汇总全天课表、专注、任务、英语、书库、课程与笔记轨迹，并生成 AI 日复盘沉淀至知识库。
- **模块化自由排版**：支持「全能仪表盘 / 极简专注台 / 紧凑信息流」一键切换或逐项控制模块显隐。

### 🗓️ 2. 大学课表与本地自动化引擎
- **独立大学课表周视图**：Mon–Sun × 12 节课网格、单双周筛选、自定义节次作息、标准 `.ics` / `.json` 导入导出、考试倒计时置顶，左侧边栏实时提示「正在上课 / 下一节课」。
- **本地自动化工作流引擎**：内置 4 套开箱即用预设（睡前复盘提醒、周报自动生成与快照备份、晨间逾期任务顺延、晚间单词复习提醒）及自定义规则、一键试运行与执行日志。

### 🎯 3. 任务与目标中枢（Tasks & OKR）
- 4 大可自定义核心模块（默认：学习 / 语言 / 工作 / 其他事项）+ 最多三层嵌套子任务集与模板。
- 支持自然语言任务解析、多模式循环任务（每日/工作日/每周）与 30 天打卡点阵、子任务清单、拖拽排序、四象限矩阵、7 日日程视图、双击行内编辑、桌面定时提醒与 5 秒撤销 Toast。

### 🍅 4. 专注自习室（复刻番茄 ToDo）
- 倒计时 / 正计时双模式、自定义待办集与习惯连续打卡、**14 轨离线高音质白噪音混音器**与 5 套一键声景预设。
- 支持 **Electron 迷你置顶悬浮计时窗**、Windows 任务栏实时进度条、24 小时黄金高效时段热力图、心流日记墙与 AI 专注复盘教练。

### 📚 5. 我的书库 & 专业多格式阅读器
- 支持 **PDF / EPUB / Markdown / TXT** 本地书籍管理与最多三层嵌套分类书架。
- 内置完整 Markdown + KaTeX 数学公式 + Mermaid 流程图渲染、进度记忆、书签、划线笔记、Anki 导出、**边读书边问 AI**（自动读取当前阅读上下文）以及知识库 `mossdesk://book/` 双向回链。

### 🎬 6. 在线课程学习室
- 支持 **B 站多 P 视频解析**、本地视频上传、零拷贝本地文件夹导入与最多三层嵌套分类。
- 同步时间戳课程笔记、画面截帧笔记、字幕导入、错题本、倍速播放与 `mossdesk://course/` 双向回链。

### 🌐 7. 英语学习中心 & 四语 AI 润色翻译器
- 内置 **5,305 雅思 / 四六级核心词库**（SM-2 艾宾浩斯遗忘曲线 + 真实人声英/美音离线缓存）与 **151 套历年真题训练**（听力 / 阅读 / 写作 / 口语模考）；全模块支持划词即查与一键加入生词本。
- **完整翻译器 · AI 润色**：支持 **简体中文 / 英语 / 德语 / 繁體中文** 四语全向互译、语音朗读与 4 种风格（学术/雅思高分、商务正式、地道母语、精炼简洁）AI 深度润色。

### 📂 8. 资料与知识库一体化工作台（File Vault Pro）
- **原位大屏预览与 PDF 原生批注**：支持 PDF（内置 4 色荧光笔高亮、页边批注、区域截图留痕、批注侧栏跳页与一键导出 Markdown 笔记至知识库）、Word (`.docx`)、Excel (`.xlsx`) / CSV 多 Sheet、`.zip` 压缩包目录树、图片灯箱缩放旋转、`highlight.js` 代码高亮与音视频播放，配备 WPS 风格常驻滚动条、目录大纲与 `Ctrl+F` 预览内查找。
- **网页一键剪藏器**：输入网址即可安全抓取（内置 SSRF 防护）并转换为整洁 Markdown，一键存入知识库或资料库。
- **桌面级效率与防误删**：`Ctrl+V` 剪贴板粘贴秒上传、最多三层嵌套自定义分组拖拽、SHA-256 重复文件扫描去重、存储空间可视化分析、批量 ZIP 打包、回收站、一键发往书库/课程、全局统一样式删除二次确认弹窗。
- **跨库语义搜索与 AI RAG 问答**：支持中英双语分词、学术同义词扩展与 BM25/TF-IDF 分块检索（资料全文、PDF 批注、知识库、书籍/课程笔记），一键生成带 `[1]..[6]` 可点击来源引用的 AI 回答（无 Key 自动降级本地摘要）。
- **全宽 Markdown & LaTeX 工作室**：支持 `/` 斜杠快捷命令菜单（表格/待办/Callout/折叠块/公式/流程图）、双栏实时预览与 `Ctrl+S` 自动同步落盘 `.md`。

### 🎨 9. 极致桌面美学与性能工程
- **7 套结构差异化皮肤**：抹茶森系 / 暖纸书卷 / 暗夜森林 / 液态玻璃 / 复古手账 / 赛博终端 / 水墨宣纸。
- **深度视觉自定义**：本地壁纸上传 + 显色/高斯模糊调节、主题强调色调色盘、5 套全局字体包、90%–110% 界面缩放、昼夜自动换肤、Windows / macOS 窗口控制按钮切换与 Windows 11 原生 Mica 半透明。
- **全局统一标签 & 关系面板**：打通资料、知识库笔记、任务、书库、课程、文献与错题七大模块的 `#标签`，点击任一标签一页汇聚全部关联项。
- **Mini Zotero 学术文献管理**：粘贴 DOI / arXiv ID 自动拉取题录与 BibTeX，关联本地 PDF，一键复制 **GB/T 7714 / APA 7th / BibTeX** 引用与导出 `.bib`。
- **AI 错题本与薄弱点复盘中心**：一键同步课程错题与英语易错词，内置薄弱点权重雷达、SM-2 间隔重复与 AI 同类变式题生成（支持 LaTeX 与无 Key 本地降级）。
- **数据健康体检 & 全局 30 天回收站**：支持 SQLite `integrity_check`、丢失文件检测、孤立记录清理、`VACUUM` 压缩，以及文件/任务/笔记/PDF 批注/文献/错题 30 天统一还原。
- **学习成就勋章 & 月度/年度可视化长图报告**：左侧导航栏奖杯入口与 `Ctrl+K` 快捷唤起，汇聚全模块成长数据与 **16 枚分级成就勋章**，展示 24 小时黄金高效时段画像、等级 XP 与趋势柱图，支持 3 套海报主题离线生成 `1080 × 1820` 高清分享长图 PNG（一键下载/复制）。
- **真混合向量 RAG 与 AI Agent 工具调用**：升级 `rag_embeddings` + Cosine + **RRF** 混合检索（兼容 OpenAI / Ollama `/v1/embeddings`，无 Key 自动降级 BM25）；新增统一 SSE 流式输出层（`POST /api/ai/stream`，支持秒中断）；AI 助理内置 7 大工作台真实工具（检索知识库、查任务/课表/专注/错题、创建任务与 `.md` 笔记），实时展示执行状态卡片。
- **局域网手机端随身 PWA**：设置中一键开启（默认关闭），扫码配对（6 位一次性配对码 + 防爆破限流 + Bearer Token），手机浏览器可「添加到主屏幕」随时查看课表/专注、勾选与新增今日待办、速记闪念直写桌面知识库。
- **桌面级安全加固**：全面启用 Electron `contextIsolation: true` / `nodeIntegration: false` / `sandbox: true` 与最小权限 Preload 桥接；通过系统 `safeStorage`（Windows DPAPI / macOS Keychain）加密存储 `ai_api_key`、`ai_embedding_api_key` 与 `lan_token`，接口与备份导出全量脱敏；全站 Markdown/公式/EPUB/Mermaid 接入 `DOMPurify` 消毒并启用严格 CSP 响应头。
- **极速按需加载、瘦身与 6 层质量门禁**：Mermaid / ELK / Cytoscape 按需动态加载，Keep-Alive LRU 上限 4，KaTeX 仅保留 `.woff2` 裁剪 ~798 KB，离屏 PDF Canvas 显存清零；`electronLanguages` 与 `app.asar` 精准瘦身（`app.asar` `337.80 → 79.71 MB`、`Setup.exe` 减小约 `51.6 MB`）；`server/index.js` 拆分为 **24** 个 `server/routes/*` 路由模块（`3,219 → 558 行`）；内置 ESLint、`checkJs`、`node --test` 单测与旧库迁移测试（5/5）、**13 套** API/安全回归测试及 **10 项**无头 Chromium 写盘 E2E。
- **极速桌面体验**：`Ctrl+K` Raycast 风格快捷命令面板、Keep-Alive 0ms 秒切板块、系统托盘常驻、启动闪屏、原生系统通知、每日自动本地快照（14 份滚动保留）与全局防白屏 ErrorBoundary。

---

## 🚀 快速开始

### 方式一：直接下载 Windows 正式版安装包（推荐）
前往 [GitHub Releases](https://github.com/XTU-Mathman/MossDesk/releases/latest) 下载：
- `MossDesk-Setup-1.6.2.exe`（标准安装程序，约 `126 MB`，内置 `electron-updater` 在线自动更新）
- `MossDesk-1.6.2.exe`（免安装绿色便携版，约 `116 MB`，双击即用）

### 方式二：源码运行 / 自行打包（开发者）
环境要求：**Node.js >= 24**（内置 `node:sqlite`，零 C++ 原生编译依赖）

```bash
git clone https://github.com/XTU-Mathman/MossDesk.git
cd MossDesk
npm install

# 构建前端并启动 Electron 桌面端
npm run build
npm run desktop

# 运行静态检查、类型检查、单元测试与旧库迁移测试、13 套 API/安全回归测试与 10 项无头 E2E 测试
npm run lint
npm run typecheck
npm run test:unit
npm test
npm run test:e2e

# 打包 Windows 安装包与便携版（输出至 release/ 目录）
npm run dist:win
```

---

## 🤖 AI 接口配置（BYOK — 可选）

MossDesk 不绑定任何收费会员，支持任意 **OpenAI 兼容接口**：
- **DeepSeek**：`https://api.deepseek.com/v1` · `deepseek-chat`
- **通义千问 / Kimi / SiliconFlow / OpenRouter / Gemini OpenAI 兼容层**
- **本地私有大模型（Ollama）**：`http://127.0.0.1:11434/v1`（无需 API Key，100% 离线运行）

> 不配置 AI Key 也可正常使用绝大多数功能（内置本地统计复盘、本地文档检索、本地词库与国内直连四语翻译）。

---

## 🔒 隐私与数据存储

- 所有数据库（`mossdesk.db`）、上传文件、Markdown 笔记、运行日志与每日自动快照均保存在本地电脑（打包版默认位于 `%APPDATA%\MossDesk\data`，开发版位于项目根目录 `data/`）。
- 零遥测、零账号强制登录、支持随时一键导出完整 JSON 备份与离线快照。

## 📄 License

本项目基于 [MIT License](./LICENSE) 开源。
