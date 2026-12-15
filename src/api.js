async function request(path, options = {}) {
  const res = await fetch(path, {
    headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
    ...options,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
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
  deleteBook: (id) => request(`/api/books/${id}`, { method: 'DELETE' }),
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
  translateText: (textOrPayload, direction = 'auto') => {
    const payload = typeof textOrPayload === 'string'
      ? { text: textOrPayload, direction }
      : textOrPayload;
    return request('/api/translate', { method: 'POST', body: JSON.stringify(payload) });
  },
};
