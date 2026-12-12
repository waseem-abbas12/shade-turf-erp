import { t } from './i18n.js';

export const API_BASE = '/api';

export function formatVertical(code) {
  if (code === 'all') return t('vertical.all');
  if (code === 'tensile_shades') return t('vertical.tensile_shades');
  if (code === 'landscaping') return t('vertical.landscaping');
  return code || '—';
}

export function formatCurrency(amount) {
  const num = Number(amount || 0);
  return `PKR ${num.toLocaleString('en-US', { maximumFractionDigits: 2 })}`;
}

export function formatNumber(val) {
  const num = Number(val || 0);
  return num.toLocaleString('en-US', { maximumFractionDigits: 2 });
}

export function formatBytes(bytes) {
  const b = Number(bytes || 0);
  if (b < 1024) return `${b} B`;
  if (b < 1024 * 1024) return `${(b / 1024).toFixed(1)} KB`;
  return `${(b / (1024 * 1024)).toFixed(2)} MB`;
}

export function formatDateTime(isoStr) {
  if (!isoStr) return '—';
  const d = new Date(isoStr.includes('T') ? isoStr : `${isoStr}Z`);
  if (Number.isNaN(d.getTime())) return isoStr;
  return d.toLocaleString([], {
    year: 'numeric',
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function escapeHtml(str) {
  if (str === null || str === undefined) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export async function apiRequest(endpoint, options = {}) {
  const opts = {
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
    ...options,
  };

  if (opts.body && typeof opts.body !== 'string') {
    opts.body = JSON.stringify(opts.body);
  }

  const res = await fetch(`${API_BASE}${endpoint}`, opts);
  const contentType = res.headers.get('content-type') || '';
  const data = contentType.includes('application/json') ? await res.json() : await res.text();

  if (!res.ok) {
    const message = (data && data.error) || `Request failed (${res.status})`;
    throw new Error(message);
  }
  return data;
}
