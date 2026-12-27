const TOKEN_KEY = 'tablesync_token';
const BRANCH_KEY = 'tablesync_branch_id';

export function getToken() {
  return localStorage.getItem(TOKEN_KEY);
}

export function setToken(token) {
  if (token) localStorage.setItem(TOKEN_KEY, token);
  else localStorage.removeItem(TOKEN_KEY);
}

export function getSelectedBranchId() {
  return localStorage.getItem(BRANCH_KEY);
}

export function setSelectedBranchId(id) {
  if (id) localStorage.setItem(BRANCH_KEY, String(id));
  else localStorage.removeItem(BRANCH_KEY);
}

export async function api(path, options = {}) {
  const token = getToken();
  const branchId = getSelectedBranchId();

  const headers = {
    'Content-Type': 'application/json',
    ...(options.headers || {}),
  };
  if (token) headers.Authorization = `Bearer ${token}`;
  if (branchId) headers['X-Branch-Id'] = branchId;

  const res = await fetch(`/api${path}`, {
    ...options,
    headers,
    body: options.body !== undefined && typeof options.body !== 'string' ? JSON.stringify(options.body) : options.body,
  });

  if (res.headers.get('content-type')?.includes('text/csv')) {
    if (!res.ok) throw new Error('Export failed');
    return res.text();
  }

  let data = null;
  try {
    data = await res.json();
  } catch {
    data = null;
  }

  if (!res.ok) {
    const err = new Error(data?.error || `Request failed (${res.status})`);
    err.status = res.status;
    err.code = data?.code;
    err.data = data;
    throw err;
  }
  return data;
}

export async function downloadWithAuth(path, filename) {
  const token = getToken();
  const branchId = getSelectedBranchId();
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (branchId) headers['X-Branch-Id'] = branchId;

  const res = await fetch(`/api${path}`, { headers });
  if (!res.ok) throw new Error('Download failed');
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
