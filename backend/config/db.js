const fs = require('fs');
const os = require('os');
const path = require('path');
const { DatabaseSync, backup: sqliteBackup } = require('node:sqlite');

const PROJECT_ROOT = path.resolve(__dirname, '../..');
const IS_VERCEL = Boolean(process.env.VERCEL);
const WRITABLE_ROOT = IS_VERCEL ? path.join(os.tmpdir(), 'shade-turf-erp') : PROJECT_ROOT;
const DATABASE_DIR = path.join(WRITABLE_ROOT, 'database');
const DB_PATH = path.join(DATABASE_DIR, 'app.db');
const SCHEMA_PATH = path.join(PROJECT_ROOT, 'database', 'schema.sql');
const SEED_PATH = path.join(PROJECT_ROOT, 'database', 'seed.sql');

let dbInstance = null;

function ensureDirectory(dirPath) {
  if (!fs.existsSync(dirPath)) {
    fs.mkdirSync(dirPath, { recursive: true });
  }
}

/**
 * Enhances Node's built-in DatabaseSync instance with convenient
 * pragma(), transaction() (with savepoint nesting), and backup() helpers.
 */
function enhanceDatabase(rawDb) {
  let txDepth = 0;

  rawDb.pragma = function pragma(statement) {
    const trimmed = String(statement || '').trim();
    if (trimmed.includes('=')) {
      rawDb.exec(`PRAGMA ${trimmed}`);
      return [];
    }
    return rawDb.prepare(`PRAGMA ${trimmed}`).all();
  };

  rawDb.transaction = function transaction(fn) {
    return function runTransaction(...args) {
      const isOuter = txDepth === 0;
      const savepointName = `sp_${txDepth}`;
      if (isOuter) {
        rawDb.exec('BEGIN IMMEDIATE');
      } else {
        rawDb.exec(`SAVEPOINT ${savepointName}`);
      }
      txDepth += 1;
      try {
        const result = fn(...args);
        txDepth -= 1;
        if (isOuter) {
          rawDb.exec('COMMIT');
        } else {
          rawDb.exec(`RELEASE SAVEPOINT ${savepointName}`);
        }
        return result;
      } catch (err) {
        txDepth -= 1;
        try {
          if (isOuter) {
            rawDb.exec('ROLLBACK');
          } else {
            rawDb.exec(`ROLLBACK TO SAVEPOINT ${savepointName}`);
            rawDb.exec(`RELEASE SAVEPOINT ${savepointName}`);
          }
        } catch (_rollbackErr) {
          // Ignore rollback failure
        }
        throw err;
      }
    };
  };

  rawDb.backup = async function backup(destinationPath) {
    return sqliteBackup(rawDb, destinationPath);
  };

  return rawDb;
}

function initSchemaAndSeed(db) {
  db.pragma('foreign_keys = ON');
  db.pragma('journal_mode = WAL');
  db.pragma('synchronous = NORMAL');

  const schemaSql = fs.readFileSync(SCHEMA_PATH, 'utf8');
  db.exec(schemaSql);

  const verticalCountRow = db.prepare('SELECT COUNT(*) AS cnt FROM verticals').get();
  if (!verticalCountRow || verticalCountRow.cnt === 0) {
    const seedSql = fs.readFileSync(SEED_PATH, 'utf8');
    const runSeed = db.transaction(() => {
      db.exec(seedSql);
    });
    runSeed();
  }
}

function getDb() {
  if (!dbInstance) {
    ensureDirectory(DATABASE_DIR);
    const rawDb = new DatabaseSync(DB_PATH);
    dbInstance = enhanceDatabase(rawDb);
    initSchemaAndSeed(dbInstance);
  }
  return dbInstance;
}

function closeDb() {
  if (dbInstance) {
    try {
      dbInstance.pragma('wal_checkpoint(TRUNCATE)');
    } catch (_err) {
      // Ignore checkpoint errors if closing during recovery
    }
    dbInstance.close();
    dbInstance = null;
  }
}

function reopenDb() {
  closeDb();
  return getDb();
}

module.exports = {
  PROJECT_ROOT,
  IS_VERCEL,
  WRITABLE_ROOT,
  DATABASE_DIR,
  DB_PATH,
  SCHEMA_PATH,
  SEED_PATH,
  DatabaseSync,
  getDb,
  closeDb,
  reopenDb,
};
