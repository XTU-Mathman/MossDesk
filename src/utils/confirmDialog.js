// Lightweight global confirmation dialog controller (Promise-based)
let listener = null;

export function registerConfirmListener(fn) {
  listener = fn;
  return () => {
    if (listener === fn) listener = null;
  };
}

export function requestConfirm({
  title = '确认删除',
  message = '确定要删除这项内容吗？',
  detail = '',
  confirmText = '确认删除',
  cancelText = '取消',
  danger = true,
} = {}) {
  if (typeof listener !== 'function') {
    if (typeof window !== 'undefined' && typeof window.confirm === 'function') {
      return Promise.resolve(window.confirm(`${title}\n${message}`));
    }
    return Promise.resolve(true);
  }
  return new Promise((resolve) => {
    listener({
      title,
      message,
      detail,
      confirmText,
      cancelText,
      danger,
      resolve,
    });
  });
}

export function confirmDelete(targetLabel = '此项内容', detail = '') {
  return requestConfirm({
    title: '确认删除',
    message: `确定要删除「${targetLabel}」吗？`,
    detail,
    confirmText: '确认删除',
    cancelText: '取消',
    danger: true,
  });
}
