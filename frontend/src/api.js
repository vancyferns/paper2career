// Static CDN-backed data access with localStorage caching.
// Zero database reads or writes: the daily worker exports `data.json` + `crops/*.jpg` to the `data` branch,
// and the browser fetches `data.json` once per session/day, caches it in localStorage, and filters locally.

const DEFAULT_DATA_BASE = 'https://raw.githubusercontent.com/vancyferns/paper2career/data';
const DATA_BASE_URL = (import.meta.env.VITE_DATA_BASE_URL || DEFAULT_DATA_BASE).replace(/\/$/, '');

const STATIC_CACHE_KEY = 'p2c:static_cache_v1';
const LEGACY_CACHE_KEY = 'p2c:jobs_cache';
const CACHE_TTL_MS = 2 * 60 * 60 * 1000; // 2 hours

export const DEMO = false;

const byDesc = (key) => (a, b) => (b[key] || '').localeCompare(a[key] || '');

function todayIST() {
  const now = new Date(Date.now() + 5.5 * 60 * 60 * 1000);
  return now.toISOString().split('T')[0];
}

function normalizeDataset(raw, cropBase) {
  const toArray = (v) => (Array.isArray(v) ? v : Object.values(v || {}));
  const jobs = toArray(raw.jobs)
    .filter((j) => j.review_status === 'published')
    .sort(byDesc('last_seen_at'));
  const job_appearances = toArray(raw.job_appearances).sort(byDesc('publication_date'));
  const ingestion_runs = toArray(raw.ingestion_runs).sort(byDesc('started_at')).slice(0, 50);
  const editions = toArray(raw.editions).sort(byDesc('publication_date'));
  return { jobs, job_appearances, ingestion_runs, editions, cropBase };
}

function readCache() {
  try {
    localStorage.removeItem(LEGACY_CACHE_KEY);
    const raw = localStorage.getItem(STATIC_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed?.dataset?.jobs) return null;
    if (Date.now() - parsed.fetchedAt > CACHE_TTL_MS) return null;
    if (parsed.fetchedDate !== todayIST()) return null;
    return parsed.dataset;
  } catch {
    return null;
  }
}

function writeCache(dataset) {
  try {
    localStorage.setItem(
      STATIC_CACHE_KEY,
      JSON.stringify({ dataset, fetchedAt: Date.now(), fetchedDate: todayIST() }),
    );
  } catch { /* storage full or blocked — ignore */ }
}

export function clearJobsCache() {
  _dataset = null;
  try { localStorage.removeItem(STATIC_CACHE_KEY); } catch { /* ignore */ }
}

let _dataset = null;
let _datasetPromise = null;

async function fetchJson(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status} fetching ${url}`);
  return res.json();
}

async function loadDataset(forceRefresh = false) {
  if (!forceRefresh && _dataset) return _dataset;

  if (!forceRefresh) {
    const cached = readCache();
    if (cached) {
      _dataset = cached;
      return _dataset;
    }
  }

  if (!forceRefresh && _datasetPromise) return _datasetPromise;

  _datasetPromise = (async () => {
    try {
      const liveUrl = DATA_BASE_URL.endsWith('.json') ? DATA_BASE_URL : `${DATA_BASE_URL}/data.json`;
      const raw = await fetchJson(liveUrl);
      const liveCropBase = DATA_BASE_URL.endsWith('.json')
        ? `${import.meta.env.BASE_URL}crops`
        : `${DATA_BASE_URL}/crops`;
      const ds = normalizeDataset(raw, liveCropBase);
      _dataset = ds;
      writeCache(ds);
      return ds;
    } catch {
      // Fallback to bundled snapshot when offline or before initial data branch push
      const fallbackRaw = await fetchJson(`${import.meta.env.BASE_URL}demo-data.json`);
      const ds = normalizeDataset(fallbackRaw, `${import.meta.env.BASE_URL}crops`);
      _dataset = ds;
      return ds;
    } finally {
      _datasetPromise = null;
    }
  })();

  return _datasetPromise;
}

// ------------------------------------------------------------------ media & public reads

/** URL of the stored evidence crop for an appearance, or null when none was saved. */
export function cropUrl(appearance) {
  const id = appearance?.crop_file_id;
  if (!id) return null;
  const base = _dataset?.cropBase || `${DATA_BASE_URL}/crops`;
  return `${base}/${id}.jpg`;
}

/** Synchronous read used by Feed to pre-populate state from memory or localStorage immediately. */
export function getCachedPublishedJobs() {
  if (_dataset) return _dataset.jobs;
  const cached = readCache();
  if (cached) {
    _dataset = cached;
    return cached.jobs;
  }
  return null;
}

export async function listPublishedJobs(forceRefresh = false) {
  const ds = await loadDataset(forceRefresh);
  return ds.jobs;
}

export async function getJob(id) {
  const ds = await loadDataset();
  return ds.jobs.find((j) => j.$id === id) || null;
}

export async function listAppearances(jobId) {
  const ds = await loadDataset();
  return ds.job_appearances.filter((a) => a.job_id === jobId);
}

export async function listRuns() {
  const ds = await loadDataset();
  return ds.ingestion_runs;
}
