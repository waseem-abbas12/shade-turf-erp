const STATE_BLOB_PATH = 'erp-state/latest-backup.json';
const BACKUP_BLOB_PREFIX = 'erp-backups/';

let blobSdkPromise = null;
let cloudHydrated = false;
let lastKnownEtag = null;
let lastCloudCheckAt = 0;
let lastCloudSyncAt = null;
let lastCloudError = null;
let inFlightSyncPromise = null;
let cloudBackupsCache = { fetchedAt: 0, items: [] };

const READ_SYNC_TTL_MS = 15000;
const WRITE_SYNC_TTL_MS = 2500;
const LIST_CACHE_TTL_MS = 10000;

function isCloudEnabled() {
  return Boolean(process.env.BLOB_READ_WRITE_TOKEN);
}

async function getBlobSdk() {
  if (!blobSdkPromise) {
    blobSdkPromise = import('@vercel/blob');
  }
  return blobSdkPromise;
}

function isNotFoundError(err) {
  if (!err) return false;
  const msg = String(err.message || '').toLowerCase();
  return err.name === 'BlobNotFoundError' || err.status === 404 || msg.includes('does not exist') || msg.includes('not found');
}

async function getPrivateBlobJson(pathname, options = {}) {
  const { get } = await getBlobSdk();
  try {
    const result = await get(pathname, {
      access: 'private',
      useCache: false,
      ...options,
    });
    if (!result) {
      return { statusCode: 404, payload: null, etag: null };
    }
    if (result.statusCode === 304) {
      return {
        statusCode: 304,
        payload: null,
        etag: result.blob?.etag || options.ifNoneMatch || null,
      };
    }
    const text = await new Response(result.stream).text();
    const payload = JSON.parse(text);
    return {
      statusCode: 200,
      payload,
      etag: result.blob?.etag || null,
      uploadedAt: result.blob?.uploadedAt || null,
      size: result.blob?.size || Buffer.byteLength(text, 'utf8'),
    };
  } catch (err) {
    if (isNotFoundError(err)) {
      return { statusCode: 404, payload: null, etag: null };
    }
    throw err;
  }
}

async function putPrivateBlobJson(pathname, payload) {
  const { put } = await getBlobSdk();
  const body = JSON.stringify(payload);
  const blob = await put(pathname, body, {
    access: 'private',
    addRandomSuffix: false,
    allowOverwrite: true,
    contentType: 'application/json',
  });
  return blob;
}

/**
 * Uploads the live full-database JSON snapshot to Vercel Private Blob.
 */
async function syncLiveStateToCloud(payload) {
  if (!isCloudEnabled()) {
    return { synced: false, reason: 'cloud_disabled' };
  }
  try {
    const blob = await putPrivateBlobJson(STATE_BLOB_PATH, payload);
    cloudHydrated = true;
    lastKnownEtag = blob.etag || lastKnownEtag;
    lastCloudCheckAt = Date.now();
    lastCloudSyncAt = new Date().toISOString();
    lastCloudError = null;
    return {
      synced: true,
      pathname: blob.pathname || STATE_BLOB_PATH,
      etag: blob.etag || null,
      syncedAt: lastCloudSyncAt,
    };
  } catch (err) {
    lastCloudError = err.message;
    throw err;
  }
}

/**
 * Persists a permanent cloud backup file for daily or pre_restore snapshots.
 */
async function saveCloudBackupSnapshot(type, jsonFilename, payload) {
  if (!isCloudEnabled()) return null;
  if (type !== 'daily' && type !== 'pre_restore') return null;

  const blobPath = `${BACKUP_BLOB_PREFIX}${type}/${jsonFilename}`;
  try {
    const blob = await putPrivateBlobJson(blobPath, payload);
    cloudBackupsCache = { fetchedAt: 0, items: [] };
    lastCloudError = null;
    return blob;
  } catch (err) {
    lastCloudError = err.message;
    console.error(`[CloudStorage] Snapshot upload warning (${blobPath}):`, err.message);
    return null;
  }
}

/**
 * Coalesced sync from Vercel Private Blob into local SQLite before handling requests.
 */
async function ensureSyncedFromCloud({ isMutation = false, exportPayloadFn, restorePayloadFn }) {
  if (!isCloudEnabled()) {
    return { cloudEnabled: false, hydrated: false };
  }

  const now = Date.now();
  const ttl = isMutation ? WRITE_SYNC_TTL_MS : READ_SYNC_TTL_MS;
  if (cloudHydrated && now - lastCloudCheckAt < ttl) {
    return { cloudEnabled: true, hydrated: true, cached: true };
  }

  if (inFlightSyncPromise) {
    return inFlightSyncPromise;
  }

  inFlightSyncPromise = (async () => {
    try {
      const fetchOpts = lastKnownEtag ? { ifNoneMatch: lastKnownEtag } : {};
      const res = await getPrivateBlobJson(STATE_BLOB_PATH, fetchOpts);

      if (res.statusCode === 304) {
        cloudHydrated = true;
        lastCloudCheckAt = Date.now();
        lastCloudError = null;
        return { cloudEnabled: true, hydrated: true, unchanged: true };
      }

      if (res.statusCode === 200 && res.payload) {
        restorePayloadFn(res.payload);
        cloudHydrated = true;
        lastKnownEtag = res.etag;
        lastCloudCheckAt = Date.now();
        lastCloudSyncAt = res.uploadedAt ? new Date(res.uploadedAt).toISOString() : new Date().toISOString();
        lastCloudError = null;
        return { cloudEnabled: true, hydrated: true, restoredFromCloud: true };
      }

      // First boot ever on this cloud store: seed initial schema & sample data into Blob
      const initialPayload = exportPayloadFn({
        backupType: 'cloud_seed',
        reason: 'Initial permanent cloud store initialization',
      });
      await syncLiveStateToCloud(initialPayload);
      return { cloudEnabled: true, hydrated: true, seededCloud: true };
    } catch (err) {
      lastCloudError = err.message;
      console.error('[CloudStorage] Cloud sync warning:', err.message);
      return { cloudEnabled: true, hydrated: cloudHydrated, error: err.message };
    } finally {
      inFlightSyncPromise = null;
    }
  })();

  return inFlightSyncPromise;
}

/**
 * Lists permanent cloud backup snapshots stored under erp-backups/.
 */
async function listCloudBackups(forceRefresh = false) {
  if (!isCloudEnabled()) return [];

  const now = Date.now();
  if (!forceRefresh && cloudBackupsCache.fetchedAt && now - cloudBackupsCache.fetchedAt < LIST_CACHE_TTL_MS) {
    return cloudBackupsCache.items;
  }

  try {
    const { list } = await getBlobSdk();
    const { blobs } = await list({ prefix: BACKUP_BLOB_PREFIX, limit: 100 });
    const items = (blobs || [])
      .map((blob) => {
        const rel = String(blob.pathname || '').slice(BACKUP_BLOB_PREFIX.length);
        const parts = rel.split('/');
        if (parts.length !== 2) return null;
        const [type, filename] = parts;
        if (!['daily', 'pre_restore', 'instant'].includes(type) || !filename.endsWith('.json')) {
          return null;
        }
        return {
          filename,
          type,
          format: 'json',
          sizeBytes: blob.size || 0,
          createdAt: blob.uploadedAt ? new Date(blob.uploadedAt).toISOString() : new Date().toISOString(),
          cloudOnly: true,
        };
      })
      .filter(Boolean);

    cloudBackupsCache = { fetchedAt: Date.now(), items };
    return items;
  } catch (err) {
    lastCloudError = err.message;
    console.error('[CloudStorage] List cloud backups warning:', err.message);
    return cloudBackupsCache.items || [];
  }
}

async function fetchCloudBackupJson(type, filename) {
  if (!isCloudEnabled()) return null;
  const pathname = `${BACKUP_BLOB_PREFIX}${type}/${filename}`;
  const res = await getPrivateBlobJson(pathname);
  return res.statusCode === 200 ? res.payload : null;
}

function getCloudStatus() {
  return {
    cloudEnabled: isCloudEnabled(),
    cloudProvider: isCloudEnabled() ? 'Vercel Private Blob' : 'Local Disk Only',
    cloudHydrated,
    lastCloudSyncAt,
    lastCloudError,
  };
}

module.exports = {
  STATE_BLOB_PATH,
  isCloudEnabled,
  syncLiveStateToCloud,
  saveCloudBackupSnapshot,
  ensureSyncedFromCloud,
  listCloudBackups,
  fetchCloudBackupJson,
  getCloudStatus,
};
