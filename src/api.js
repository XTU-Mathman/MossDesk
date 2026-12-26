import { requestConfirm } from './utils/confirmDialog.js';

function getDeletePromptInfo(path = '', options = {}) {
  const method = String(options.method || 'GET').toUpperCase();
  if (path === '/api/files/empty-trash') {
    return {
      title: '确认清空回收站',
      message: '确定要彻底清空回收站中的所有文件吗？',
      detail: '此操作不可恢复，文件将从本地磁盘永久删除。',
      confirmText: '彻底清空',
    };
  }
  if (path === '/api/files/batch-action' && options.body) {
    try {
      const b = JSON.parse(options.body);
      if (b.action === 'permanent_delete') {
        return {
          title: '确认彻底删除',
          message: `确定要永久删除选中的 ${b.ids?.length || 0} 个文件吗？`,
          detail: '此操作不可恢复。',
          confirmText: '永久删除',
        };
      }
      if (b.action === 'trash') {
        return {
          title: '确认移入回收站',
          message: `确定要将选中的 ${b.ids?.length || 0} 个文件移入回收站吗？`,
          detail: '后续可在回收站中一键还原。',
          confirmText: '移入回收站',
        };
      }
    } catch { /* ignore */ }
    return null;
  }
  if (path === '/api/tasks/batch-action' && options.body) {
    try {
      const b = JSON.parse(options.body);
      if (b.action === 'delete') {
        return {
          title: '确认批量删除任务',
          message: `确定要删除选中的 ${b.ids?.length || 0} 条任务吗？`,
          detail: '删除后无法恢复。',
          confirmText: '确认删除',
        };
      }
    } catch { /* ignore */ }
    return null;
  }
  if (method !== 'DELETE') return null;

  if (path.startsWith('/api/tasks/')) return { title: '确认删除任务', message: '确定要删除这条任务吗？', detail: '删除后如需恢复，可在 5 秒内点击底部「撤销」。' };
  if (path.startsWith('/api/task-sets/')) return { title: '确认删除子分组 / 任务集', message: '确定要删除这个子分组 / 任务集吗？', detail: '里面的任务本身会保留，不会被删除。' };
  if (path.startsWith('/api/task-set-templates/')) return { title: '确认删除模板', message: '确定要删除这个任务集模板吗？' };
  if (path.startsWith('/api/goal-snapshots/')) return { title: '确认删除目标快照', message: '确定要删除这条历史目标快照吗？' };
  if (path.includes('/ai-chat')) return { title: '确认清空 AI 对话', message: '确定要清空历史 AI 对话记录吗？', confirmText: '确认清空' };
  if (path.includes('/cover')) return { title: '确认恢复默认封面', message: '确定要清除自定义封面并恢复默认样式吗？', confirmText: '确认清除' };
  if (path.startsWith('/api/books/')) return { title: '确认移除书籍', message: '确定要从书库中删除这本书籍吗？', detail: '该书的阅读进度与关联书摘也会一并移除。' };
  if (path.startsWith('/api/bookmarks/')) return { title: '确认删除书签', message: '确定要删除这个书签吗？' };
  if (path.startsWith('/api/book-notes/')) return { title: '确认删除书摘笔记', message: '确定要删除这条阅读笔记吗？' };
  if (path.startsWith('/api/courses/')) return { title: '确认删除课程', message: '确定要移除这门在线课程吗？', detail: '该课程的剧集列表、学习进度与笔记将一并移除。' };
  if (path.startsWith('/api/course-episodes/')) return { title: '确认删除剧集', message: '确定要删除这一集课程视频吗？' };
  if (path.startsWith('/api/course-notes/')) return { title: '确认删除课程笔记', message: '确定要删除这条时间轴笔记吗？' };
  if (path.startsWith('/api/course-mistakes/')) return { title: '确认删除错题记录', message: '确定要删除这条课程错题记录吗？' };
  if (path.startsWith('/api/english/vocab/')) return { title: '确认删除词汇', message: '确定要从词库中删除这个单词吗？' };
  if (path.startsWith('/api/english/corpus/')) return { title: '确认删除语料', message: '确定要删除这条写作/口语语料吗？' };
  if (path.startsWith('/api/focus/collections/')) return { title: '确认删除待办集', message: '确定要删除这个专注待办集吗？' };
  if (path.startsWith('/api/focus/todos/')) return { title: '确认删除专注待办', message: '确定要删除这条专注待办事项吗？' };
  if (path.startsWith('/api/focus/sessions/')) return { title: '确认删除专注记录', message: '确定要删除这条番茄专注历史记录吗？' };
  if (path.startsWith('/api/file-folders/')) return { title: '确认删除文件夹', message: '确定要删除这个文件夹吗？', detail: '文件本身会保留在资料库中。' };
  if (path.startsWith('/api/files/')) {
    if (path.includes('permanent=1')) {
      return { title: '确认彻底删除文件', message: '确定要永久删除这个文件吗？', detail: '此操作不可恢复，文件将从磁盘删除。', confirmText: '永久删除' };
    }
    return { title: '确认删除文件', message: '确定要将这个文件移入回收站吗？', detail: '后续可在回收站中还原。', confirmText: '移入回收站' };
  }
  if (path.startsWith('/api/notes/')) return { title: '确认删除知识笔记', message: '确定要删除这篇知识库 Markdown 笔记吗？', detail: '对应的本地 .md 文件也会一并删除。' };
  if (path.startsWith('/api/timetable/')) return { title: '确认删除课表日程', message: '确定要从课表中删除这节课程 / 固定日程吗？' };
  if (path.startsWith('/api/automations/')) return { title: '确认删除自动化规则', message: '确定要删除这条定时自动化规则吗？' };
  if (path.startsWith('/api/file-annotations/')) return { title: '确认删除 PDF 批注', message: '确定要删除这条 PDF 高亮与批注吗？', detail: '删除后可在 30 天内通过「回收站」恢复。' };
  if (path.startsWith('/api/literature/')) return { title: '确认删除学术文献', message: '确定要将这篇文献移入回收站吗？', detail: '删除后可在 30 天内通过「回收站」恢复。' };
  if (path.startsWith('/api/mistakes/')) return { title: '确认删除错题', message: '确定要将这道错题移入回收站吗？', detail: '删除后可在 30 天内通过「回收站」恢复。' };
  if (path.startsWith('/api/trash/')) return { title: '确认永久删除', message: '确定要彻底删除这条回收站记录吗？', detail: '此操作不可恢复。', confirmText: '永久删除' };
  if (path === '/api/trash/empty') return { title: '确认清空回收站', message: '确定要彻底清空回收站中的所有内容吗？', detail: '此操作不可恢复。', confirmText: '彻底清空' };
  if (path === '/api/settings/wallpaper') return { title: '确认清除壁纸', message: '确定要清除自定义背景壁纸吗？', confirmText: '确认清除' };
  return { title: '确认删除', message: '确定要删除这项内容吗？' };
}

/**
 * @param {string} path
 * @param {any} [options]
 */
async function request(path, options = {}) {
  const { skipConfirm = false, ...fetchOptions } = options;
  if (!skipConfirm) {
    const prompt = getDeletePromptInfo(path, fetchOptions);
    if (prompt) {
      const ok = await requestConfirm(prompt);
      if (!ok) {
        /** @type {any} */
        const err = new Error('已取消删除');
        err.isCancelled = true;
        throw err;
      }
    }
  }
  const res = await fetch(path, {
    headers: { 'Content-Type': 'application/json', ...(fetchOptions.headers || {}) },
    ...fetchOptions,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    /** @type {any} */
    const err = new Error(data.error || `请求失败 (${res.status})`);
    err.needsConfig = Boolean(data.needsConfig);
    throw err;
  }
  return data;
}

export const api = {
  bootstrap: (year, month) => {
    const q = year && month ? `?year=${year}&month=${month}` : '';
    return request(`/api/bootstrap${q}`);
  },
  getHeatmap: (year, month) => request(`/api/heatmap?year=${year}&month=${month}`),
  getNews: (date) => request(`/api/news${date ? `?date=${encodeURIComponent(date)}` : ''}`),
  refreshNews: () => request('/api/news/refresh', { method: 'POST' }),

  createTask: (payload) => request('/api/tasks', { method: 'POST', body: JSON.stringify(payload) }),
  createTasksBatch: (tasks) => request('/api/tasks/batch', { method: 'POST', body: JSON.stringify({ tasks }) }),
  updateTask: (id, patch) => request(`/api/tasks/${id}`, { method: 'PATCH', body: JSON.stringify(patch) }),
  deleteTask: (id) => request(`/api/tasks/${id}`, { method: 'DELETE' }),
  reorderTasks: (orderedIds) => request('/api/tasks/reorder', { method: 'POST', body: JSON.stringify({ orderedIds }) }),
  batchTaskAction: (payload) => request('/api/tasks/batch-action', { method: 'POST', body: JSON.stringify(payload) }),
  createTaskSet: (payload) => request('/api/task-sets', { method: 'POST', body: JSON.stringify(payload) }),
  updateTaskSet: (id, patch) => request(`/api/task-sets/${id}`, { method: 'PATCH', body: JSON.stringify(patch) }),
  deleteTaskSet: (id) => request(`/api/task-sets/${id}`, { method: 'DELETE' }),
  saveTaskSetTemplate: (id) => request(`/api/task-sets/${id}/save-template`, { method: 'POST', body: '{}' }),
  applyTaskSetTemplate: (id, payload = {}) => request(`/api/task-set-templates/${id}/apply`, { method: 'POST', body: JSON.stringify(payload) }),
  deleteTaskSetTemplate: (id) => request(`/api/task-set-templates/${id}`, { method: 'DELETE' }),
  createGoalSnapshot: (payload = {}) => request('/api/goal-snapshots', { method: 'POST', body: JSON.stringify(payload) }),
  deleteGoalSnapshot: (id) => request(`/api/goal-snapshots/${id}`, { method: 'DELETE' }),

  updateGoal: (id, patch) => request(`/api/goals/${id}`, { method: 'PATCH', body: JSON.stringify(patch) }),
  updateReading: (id, patch) => request(`/api/reading/${id}`, { method: 'PATCH', body: JSON.stringify(patch) }),
  createBook: (payload) => request('/api/books', { method: 'POST', body: JSON.stringify(payload) }),
  updateBook: (id, patch) => request(`/api/books/${id}`, { method: 'PATCH', body: JSON.stringify(patch) }),
  deleteBook: (id, opts = {}) => request(`/api/books/${id}`, { method: 'DELETE', ...opts }),
  async uploadBookCover(bookId, file) {
    const res = await fetch(`/api/books/${bookId}/cover`, {
      method: 'POST',
      headers: {
        'Content-Type': file.type || 'image/jpeg',
        'x-filename': encodeURIComponent(file.name || 'cover.jpg'),
      },
      body: file,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || '封面上传失败');
    return data;
  },
  resetBookCover: (bookId) => request(`/api/books/${bookId}/cover`, { method: 'DELETE' }),
  fetchOpdsFeed: (url) => request('/api/books/opds-fetch', { method: 'POST', body: JSON.stringify({ url }) }),
  importOpdsBook: (payload) => request('/api/books/opds-import', { method: 'POST', body: JSON.stringify(payload) }),

  getBookReaderData: (id) => request(`/api/books/${id}/reader-data`),
  getAllBookNotes: () => request('/api/books/all-notes'),
  getAnkiExportUrl: (bookId) => `/api/books/${bookId}/export-anki`,
  getBookStructure: (id) => request(`/api/books/${id}/structure`),
  getBookChapter: (id, index) => request(`/api/books/${id}/chapter/${index}`),
  saveBookPosition: (id, payload) => request(`/api/books/${id}/position`, { method: 'POST', body: JSON.stringify(payload) }),
  createBookmark: (bookId, payload) => request(`/api/books/${bookId}/bookmarks`, { method: 'POST', body: JSON.stringify(payload) }),
  deleteBookmark: (id) => request(`/api/bookmarks/${id}`, { method: 'DELETE' }),
  createBookNote: (bookId, payload) => request(`/api/books/${bookId}/notes`, { method: 'POST', body: JSON.stringify(payload) }),
  updateBookNote: (id, patch) => request(`/api/book-notes/${id}`, { method: 'PATCH', body: JSON.stringify(patch) }),
  deleteBookNote: (id) => request(`/api/book-notes/${id}`, { method: 'DELETE' }),
  exportBookNotesToKb: (bookId) => request(`/api/books/${bookId}/export-notes`, { method: 'POST' }),
  chatBookAi: (bookId, payload) => request(`/api/books/${bookId}/ai-chat`, { method: 'POST', body: JSON.stringify(payload) }),
  clearBookAiChat: (bookId) => request(`/api/books/${bookId}/ai-chat`, { method: 'DELETE' }),
  translateBookText: (bookId, payload) => request(`/api/books/${bookId}/translate`, { method: 'POST', body: JSON.stringify(payload) }),
  generateBookStudyCard: (bookId, payload) => request(`/api/books/${bookId}/study-card`, { method: 'POST', body: JSON.stringify(payload) }),

  // Online Courses APIs
  parseCourseUrl: (url) => request('/api/courses/parse-url', { method: 'POST', body: JSON.stringify({ url }) }),
  createCourse: (payload) => request('/api/courses', { method: 'POST', body: JSON.stringify(payload) }),
  updateCourse: (id, patch) => request(`/api/courses/${id}`, { method: 'PATCH', body: JSON.stringify(patch) }),
  deleteCourse: (id) => request(`/api/courses/${id}`, { method: 'DELETE' }),
  getCourseDetail: (id) => request(`/api/courses/${id}/detail`),
  saveCoursePosition: (id, payload) => request(`/api/courses/${id}/position`, { method: 'POST', body: JSON.stringify(payload) }),
  addCourseEpisode: (courseId, payload) => request(`/api/courses/${courseId}/episodes`, { method: 'POST', body: JSON.stringify(payload) }),
  updateCourseEpisode: (id, patch) => request(`/api/course-episodes/${id}`, { method: 'PATCH', body: JSON.stringify(patch) }),
  deleteCourseEpisode: (id) => request(`/api/course-episodes/${id}`, { method: 'DELETE' }),
  createCourseNote: (courseId, payload) => request(`/api/courses/${courseId}/notes`, { method: 'POST', body: JSON.stringify(payload) }),
  updateCourseNote: (id, patch) => request(`/api/course-notes/${id}`, { method: 'PATCH', body: JSON.stringify(patch) }),
  deleteCourseNote: (id) => request(`/api/course-notes/${id}`, { method: 'DELETE' }),
  exportCourseNotesToKb: (courseId) => request(`/api/courses/${courseId}/export-notes`, { method: 'POST' }),
  chatCourseAi: (courseId, payload) => request(`/api/courses/${courseId}/ai-chat`, { method: 'POST', body: JSON.stringify(payload) }),
  clearCourseAiChat: (courseId) => request(`/api/courses/${courseId}/ai-chat`, { method: 'DELETE' }),
  runCourseAiTool: (courseId, payload) => request(`/api/courses/${courseId}/ai-tool`, { method: 'POST', body: JSON.stringify(payload) }),
  uploadCourseSubtitle: (courseId, payload) => request(`/api/courses/${courseId}/subtitles`, { method: 'POST', body: JSON.stringify(payload) }),
  createCourseMistake: (courseId, payload) => request(`/api/courses/${courseId}/mistakes`, { method: 'POST', body: JSON.stringify(payload) }),
  updateCourseMistake: (id, patch) => request(`/api/course-mistakes/${id}`, { method: 'PATCH', body: JSON.stringify(patch) }),
  deleteCourseMistake: (id) => request(`/api/course-mistakes/${id}`, { method: 'DELETE' }),
  importCourseFolder: (payload) => request('/api/courses/import-folder', { method: 'POST', body: JSON.stringify(payload) }),
  createCourseStudyPlan: (courseId, payload) => request(`/api/courses/${courseId}/study-plan`, { method: 'POST', body: JSON.stringify(payload) }),
  getEpisodeStreamUrl: (epId) => `/api/course-episodes/${epId}/stream`,

  // English Learning (IELTS & CET-4/6) APIs
  getEnglishDashboard: (exam = 'ALL') => request(`/api/english/dashboard?exam=${encodeURIComponent(exam)}`),
  getEnglishPastPaper: (id) => request(`/api/english/past-papers/${encodeURIComponent(id)}`),
  searchEnglishVocab: ({ exam = 'ALL', q = '', page = 1, limit = 50 } = {}) =>
    request(`/api/english/vocab/search?exam=${encodeURIComponent(exam)}&q=${encodeURIComponent(q)}&page=${page}&limit=${limit}`),
  addEnglishVocab: (payload) => request('/api/english/vocab', { method: 'POST', body: JSON.stringify(payload) }),
  importEnglishVocab: (payload) => request('/api/english/vocab/import', { method: 'POST', body: JSON.stringify(payload) }),
  updateEnglishVocab: (id, patch) => request(`/api/english/vocab/${id}`, { method: 'PATCH', body: JSON.stringify(patch) }),
  reviewEnglishVocab: (id, quality) => request(`/api/english/vocab/${id}/review`, { method: 'POST', body: JSON.stringify({ quality }) }),
  deleteEnglishVocab: (id) => request(`/api/english/vocab/${id}`, { method: 'DELETE' }),
  getEnglishAudioUrl: (word, accent = 'uk') => `/api/english/audio?word=${encodeURIComponent(word)}&accent=${encodeURIComponent(accent)}`,
  getEnglishAnkiUrl: (exam = 'ALL') => `/api/english/vocab/export-anki?exam=${encodeURIComponent(exam)}`,
  logEnglishStudy: (payload) => request('/api/english/log', { method: 'POST', body: JSON.stringify(payload) }),
  runEnglishAi: (payload) => request('/api/english/ai', { method: 'POST', body: JSON.stringify(payload) }),
  getEnglishSkills: () => request('/api/english/skills'),
  createEnglishSprintPlan: (payload) => request('/api/english/sprint-plan', { method: 'POST', body: JSON.stringify(payload || {}) }),
  getEnglishCorpus: () => request('/api/english/corpus'),
  addEnglishCorpus: (payload) => request('/api/english/corpus', { method: 'POST', body: JSON.stringify(payload) }),
  deleteEnglishCorpus: (id) => request(`/api/english/corpus/${id}`, { method: 'DELETE' }),
  exportEnglishSprintBooklet: () => request('/api/english/sprint-booklet', { method: 'POST' }),
  scanEnglishVocab: (words) => request('/api/english/vocab/scan', { method: 'POST', body: JSON.stringify({ words }) }),
  exportEnglishEssayToKb: (id) => request(`/api/english/essays/${id}/export-kb`, { method: 'POST' }),

  // Focus Studio (TomatoToDo) APIs
  getFocusDashboard: (date = '', month = '') => {
    const qs = new URLSearchParams();
    if (date) qs.set('date', date);
    if (month) qs.set('month', month);
    const q = qs.toString();
    return request(`/api/focus/dashboard${q ? `?${q}` : ''}`);
  },
  addFocusCollection: (payload) => request('/api/focus/collections', { method: 'POST', body: JSON.stringify(payload) }),
  updateFocusCollection: (id, patch) => request(`/api/focus/collections/${id}`, { method: 'PATCH', body: JSON.stringify(patch) }),
  deleteFocusCollection: (id) => request(`/api/focus/collections/${id}`, { method: 'DELETE' }),
  addFocusTodo: (payload) => request('/api/focus/todos', { method: 'POST', body: JSON.stringify(payload) }),
  updateFocusTodo: (id, patch) => request(`/api/focus/todos/${id}`, { method: 'PATCH', body: JSON.stringify(patch) }),
  reorderFocusTodos: (orderedIds) => request('/api/focus/todos/reorder', { method: 'POST', body: JSON.stringify({ orderedIds }) }),
  checkinFocusHabit: (id) => request(`/api/focus/todos/${id}/checkin`, { method: 'POST' }),
  deleteFocusTodo: (id) => request(`/api/focus/todos/${id}`, { method: 'DELETE' }),
  logFocusSession: (payload) => request('/api/focus/sessions', { method: 'POST', body: JSON.stringify(payload) }),
  updateFocusSession: (id, patch) => request(`/api/focus/sessions/${id}`, { method: 'PATCH', body: JSON.stringify(patch) }),
  deleteFocusSession: (id) => request(`/api/focus/sessions/${id}`, { method: 'DELETE' }),
  runFocusAiCoach: () => request('/api/focus/ai-coach', { method: 'POST', body: '{}' }),

  /**
   * @param {File} file
   * @param {{ moduleName?: string, category?: string, folderId?: number, onProgress?: (pct: number) => void }} [opts]
   */
  uploadFile(file, { moduleName = '学习', category = 'auto', folderId = 0, onProgress } = {}) {
    if (typeof onProgress === 'function' && typeof XMLHttpRequest !== 'undefined') {
      return new Promise((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        xhr.open('POST', '/api/files');
        xhr.setRequestHeader('Content-Type', file.type || 'application/octet-stream');
        xhr.setRequestHeader('x-filename', encodeURIComponent(file.name));
        xhr.setRequestHeader('x-module', encodeURIComponent(moduleName));
        xhr.setRequestHeader('x-category', encodeURIComponent(category));
        xhr.setRequestHeader('x-folder-id', String(folderId || 0));
        xhr.setRequestHeader('x-mime', file.type || 'application/octet-stream');
        xhr.upload.onprogress = (ev) => {
          if (ev.lengthComputable) {
            onProgress(Math.min(99, Math.round((ev.loaded / ev.total) * 100)));
          }
        };
        xhr.onload = () => {
          let data = {};
          try { data = JSON.parse(xhr.responseText || '{}'); } catch { /* ignore */ }
          if (xhr.status >= 200 && xhr.status < 300) {
            onProgress(100);
            resolve(data);
          } else {
            reject(new Error(data.error || `文件上传失败 (${xhr.status})`));
          }
        };
        xhr.onerror = () => reject(new Error('网络错误，文件上传失败'));
        xhr.send(file);
      });
    }
    return fetch('/api/files', {
      method: 'POST',
      headers: {
        'Content-Type': file.type || 'application/octet-stream',
        'x-filename': encodeURIComponent(file.name),
        'x-module': encodeURIComponent(moduleName),
        'x-category': encodeURIComponent(category),
        'x-folder-id': String(folderId || 0),
        'x-mime': file.type || 'application/octet-stream',
      },
      body: file,
    }).then(async (res) => {
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || '文件上传失败');
      return data;
    });
  },
  updateFile: (id, patch) => request(`/api/files/${id}`, { method: 'PATCH', body: JSON.stringify(patch) }),
  deleteFile: (id, permanent = false) => request(`/api/files/${id}${permanent ? '?permanent=1' : ''}`, { method: 'DELETE' }),
  restoreFile: (id) => request(`/api/files/${id}/restore`, { method: 'POST', body: '{}' }),
  emptyFileTrash: () => request('/api/files/empty-trash', { method: 'POST', body: '{}' }),
  createFileFolder: (payload) => request('/api/file-folders', { method: 'POST', body: JSON.stringify(payload) }),
  updateFileFolder: (id, patch) => request(`/api/file-folders/${id}`, { method: 'PATCH', body: JSON.stringify(patch) }),
  deleteFileFolder: (id) => request(`/api/file-folders/${id}`, { method: 'DELETE' }),
  batchFileAction: (payload) => request('/api/files/batch-action', { method: 'POST', body: JSON.stringify(payload) }),
  getFileFullText: (id) => request(`/api/files/${id}/text`),
  getFileOfficePreview: (id) => request(`/api/files/${id}/office-preview`),
  getFileZipPreview: (id) => request(`/api/files/${id}/zip-preview`),
  getFileDuplicates: () => request('/api/files/duplicates'),
  getFileStorageAnalytics: () => request('/api/files/storage-analytics'),
  getFileAiChat: (id) => request(`/api/files/${id}/ai-chat`),
  sendFileAiChat: (id, message) => request(`/api/files/${id}/ai-chat`, { method: 'POST', body: JSON.stringify({ message }) }),
  clearFileAiChat: (id) => request(`/api/files/${id}/ai-chat`, { method: 'DELETE' }),
  classifyFileWithAi: (id, apply = true) => request(`/api/files/${id}/ai-classify`, { method: 'POST', body: JSON.stringify({ apply }) }),
  extractFileToKbNote: (id) => request(`/api/files/${id}/ai-to-note`, { method: 'POST', body: '{}' }),
  async downloadBatchFilesZip(ids) {
    const res = await fetch('/api/files/batch-zip', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ids }),
    });
    if (!res.ok) throw new Error('打包下载失败');
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `MossDesk_资料打包_${new Date().toISOString().slice(0, 10)}.zip`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  },

  createNote: (payload) => request('/api/notes', { method: 'POST', body: JSON.stringify(payload) }),
  updateNote: (id, patch) => request(`/api/notes/${id}`, { method: 'PATCH', body: JSON.stringify(patch) }),
  deleteNote: (id) => request(`/api/notes/${id}`, { method: 'DELETE' }),

  updateSettings: (patch) => request('/api/settings', { method: 'PATCH', body: JSON.stringify(patch) }),
  async uploadWallpaper(file) {
    const res = await fetch('/api/settings/wallpaper', {
      method: 'POST',
      headers: {
        'Content-Type': file.type || 'image/jpeg',
        'x-filename': encodeURIComponent(file.name || 'wallpaper.jpg'),
      },
      body: file,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || '壁纸上传失败');
    return data;
  },
  clearWallpaper: () => request('/api/settings/wallpaper', { method: 'DELETE' }),
  createBackupSnapshot: () => request('/api/backup/snapshot', { method: 'POST' }),

  testAi: (config) => request('/api/ai/test', { method: 'POST', body: JSON.stringify(config) }),
  generateReview: () => request('/api/ai/review', { method: 'POST' }),
  breakdownTasks: (prompt, due_date) =>
    request('/api/ai/breakdown', { method: 'POST', body: JSON.stringify({ prompt, due_date }) }),
  summarizeFile: (file_id) =>
    request('/api/ai/summarize-file', { method: 'POST', body: JSON.stringify({ file_id }) }),
  chatAi: (message, history, sources) =>
    request('/api/ai/chat', { method: 'POST', body: JSON.stringify({ message, history, sources }) }),
  checkAppUpdate: () => request('/api/system/check-update'),

  // Timetable (#10)
  getTimetable: () => request('/api/timetable'),
  createTimetableEntry: (payload) => request('/api/timetable', { method: 'POST', body: JSON.stringify(payload) }),
  updateTimetableEntry: (id, patch) => request(`/api/timetable/${id}`, { method: 'PATCH', body: JSON.stringify(patch) }),
  deleteTimetableEntry: (id) => request(`/api/timetable/${id}`, { method: 'DELETE' }),
  importTimetableEntries: (entries) => request('/api/timetable/import', { method: 'POST', body: JSON.stringify({ entries }) }),

  // Local Automation Workflow Engine (#25)
  getAutomations: () => request('/api/automations'),
  createAutomation: (payload) => request('/api/automations', { method: 'POST', body: JSON.stringify(payload) }),
  updateAutomation: (id, patch) => request(`/api/automations/${id}`, { method: 'PATCH', body: JSON.stringify(patch) }),
  deleteAutomation: (id) => request(`/api/automations/${id}`, { method: 'DELETE' }),
  runAutomationNow: (id) => request(`/api/automations/${id}/run`, { method: 'POST', body: '{}' }),
  tickAutomations: () => request('/api/automations/tick', { method: 'POST', body: '{}' }),

  // Daily Timeline Panoramic Review (#3)
  getDailyTimeline: (date = '') => request(`/api/timeline${date ? `?date=${encodeURIComponent(date)}` : ''}`),
  generateDailyTimelineReview: (payload) => request('/api/timeline/ai-review', { method: 'POST', body: JSON.stringify(payload) }),

  // PDF Native Highlights & Margin Annotations (#6)
  getFileAnnotations: (fileId) => request(`/api/files/${fileId}/annotations`),
  createFileAnnotation: (fileId, payload) => request(`/api/files/${fileId}/annotations`, { method: 'POST', body: JSON.stringify(payload) }),
  updateFileAnnotation: (id, patch) => request(`/api/file-annotations/${id}`, { method: 'PATCH', body: JSON.stringify(patch) }),
  deleteFileAnnotation: (id) => request(`/api/file-annotations/${id}`, { method: 'DELETE' }),
  exportFileAnnotationsToNote: (fileId) => request(`/api/files/${fileId}/annotations/export-note`, { method: 'POST', body: '{}' }),

  // Web Clipper (#7)
  clipWebUrl: (payload) => request('/api/clip-url', { method: 'POST', body: JSON.stringify(payload) }),

  // Local Semantic Vector Search & Cross-Vault AI RAG (#10)
  semanticSearch: (payload) => request('/api/search/semantic', { method: 'POST', body: JSON.stringify(payload) }),

  // Achievements & Annual/Monthly Visual Report (#14)
  getAchievementsReport: ({ scope = 'year', year = '', month = '' } = {}) => {
    const qs = new URLSearchParams();
    if (scope) qs.set('scope', scope);
    if (year) qs.set('year', String(year));
    if (month) qs.set('month', String(month));
    return request(`/api/achievements/report?${qs.toString()}`);
  },

  // Global Tag & Relation Hub (#3)
  getGlobalTags: () => request('/api/tags'),
  getGlobalTagItems: (tag) => request(`/api/tags/items?tag=${encodeURIComponent(tag)}`),

  // Mini Zotero Literature Manager (#6)
  getLiterature: ({ status = 'all', q = '' } = {}) => {
    const qs = new URLSearchParams();
    if (status && status !== 'all') qs.set('status', status);
    if (q) qs.set('q', q);
    return request(`/api/literature${qs.toString() ? `?${qs.toString()}` : ''}`);
  },
  fetchLiteratureMeta: (identifier) => request('/api/literature/fetch', { method: 'POST', body: JSON.stringify({ identifier }) }),
  createLiterature: (payload) => request('/api/literature', { method: 'POST', body: JSON.stringify(payload) }),
  updateLiterature: (id, patch) => request(`/api/literature/${id}`, { method: 'PATCH', body: JSON.stringify(patch) }),
  deleteLiterature: (id) => request(`/api/literature/${id}`, { method: 'DELETE' }),

  // AI Mistake Book & Weakness Review Hub (#7)
  getMistakes: ({ subject = '', filter = 'all', q = '' } = {}) => {
    const qs = new URLSearchParams();
    if (subject && subject !== '全部') qs.set('subject', subject);
    if (filter && filter !== 'all') qs.set('filter', filter);
    if (q) qs.set('q', q);
    return request(`/api/mistakes${qs.toString() ? `?${qs.toString()}` : ''}`);
  },
  syncMistakes: () => request('/api/mistakes/sync', { method: 'POST', body: '{}' }),
  createMistake: (payload) => request('/api/mistakes', { method: 'POST', body: JSON.stringify(payload) }),
  updateMistake: (id, patch) => request(`/api/mistakes/${id}`, { method: 'PATCH', body: JSON.stringify(patch) }),
  deleteMistake: (id) => request(`/api/mistakes/${id}`, { method: 'DELETE' }),
  reviewMistake: (id, rating) => request(`/api/mistakes/${id}/review`, { method: 'POST', body: JSON.stringify({ rating }) }),
  generateMistakeVariation: (id) => request(`/api/mistakes/${id}/ai-variation`, { method: 'POST', body: '{}' }),

  // Data Health Check & Unified 30-Day Recycle Bin (#15)
  getHealthCheck: () => request('/api/health/check'),
  repairHealth: (action = 'all') => request('/api/health/repair', { method: 'POST', body: JSON.stringify({ action }) }),
  getUnifiedTrash: () => request('/api/trash'),
  restoreTrashItem: (kind, id) => request('/api/trash/restore', { method: 'POST', body: JSON.stringify({ kind, id }) }),
  deleteTrashItemForever: (kind, id) => request(`/api/trash/${kind}/${id}`, { method: 'DELETE' }),
  emptyUnifiedTrash: (onlyExpired = false) => request('/api/trash/empty', { method: 'POST', body: JSON.stringify({ onlyExpired }) }),
  translateText: (textOrPayload, direction = 'auto') => {
    const payload = typeof textOrPayload === 'string'
      ? { text: textOrPayload, direction }
      : textOrPayload;
    return request('/api/translate', { method: 'POST', body: JSON.stringify(payload) });
  },
};
