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

  async uploadFile(file, { moduleName = '科研', category = 'auto' } = {}) {
    const res = await fetch('/api/files', {
      method: 'POST',
      headers: {
        'Content-Type': file.type || 'application/octet-stream',
        'x-filename': encodeURIComponent(file.name),
        'x-module': encodeURIComponent(moduleName),
        'x-category': encodeURIComponent(category),
        'x-mime': file.type || 'application/octet-stream',
      },
      body: file,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || '文件上传失败');
    return data;
  },
  updateFile: (id, patch) => request(`/api/files/${id}`, { method: 'PATCH', body: JSON.stringify(patch) }),
  deleteFile: (id) => request(`/api/files/${id}`, { method: 'DELETE' }),

  createNote: (payload) => request('/api/notes', { method: 'POST', body: JSON.stringify(payload) }),
  updateNote: (id, patch) => request(`/api/notes/${id}`, { method: 'PATCH', body: JSON.stringify(patch) }),
  deleteNote: (id) => request(`/api/notes/${id}`, { method: 'DELETE' }),

  updateSettings: (patch) => request('/api/settings', { method: 'PATCH', body: JSON.stringify(patch) }),
  createBackupSnapshot: () => request('/api/backup/snapshot', { method: 'POST' }),

  testAi: (config) => request('/api/ai/test', { method: 'POST', body: JSON.stringify(config) }),
  generateReview: () => request('/api/ai/review', { method: 'POST' }),
  breakdownTasks: (prompt, due_date) =>
    request('/api/ai/breakdown', { method: 'POST', body: JSON.stringify({ prompt, due_date }) }),
  summarizeFile: (file_id) =>
    request('/api/ai/summarize-file', { method: 'POST', body: JSON.stringify({ file_id }) }),
  chatAi: (message, history) =>
    request('/api/ai/chat', { method: 'POST', body: JSON.stringify({ message, history }) }),
};
