const fs = require('fs');
const path = require('path');
const Database = require('better-sqlite3');

class VideoStoreService {
  constructor() {
    const configuredPath = String(process.env.SQLITE_DB_PATH || '').trim();
    this.dbPath = configuredPath || path.join(__dirname, '..', '..', 'data', 'video_state.db');
    this.ensureParentDir(this.dbPath);
    this.db = new Database(this.dbPath);
    this.db.pragma('journal_mode = WAL');
    this.db.pragma('synchronous = NORMAL');
    this.initSchema();
  }

  ensureParentDir(filePath) {
    const parentDir = path.dirname(filePath);
    if (!fs.existsSync(parentDir)) {
      fs.mkdirSync(parentDir, { recursive: true });
    }
  }

  nowIso() {
    return new Date().toISOString();
  }

  initSchema() {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS videos (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        source_platform TEXT NOT NULL DEFAULT 'facebook',
        profile_url TEXT,
        original_url TEXT NOT NULL,
        normalized_url TEXT NOT NULL UNIQUE,
        video_id TEXT,
        title TEXT,
        status TEXT NOT NULL DEFAULT 'discovered',
        hub_uploaded INTEGER NOT NULL DEFAULT 0,
        retry_count INTEGER NOT NULL DEFAULT 0,
        last_error TEXT,
        last_attempt_at TEXT,
        first_seen_at TEXT NOT NULL,
        last_seen_at TEXT NOT NULL,
        uploaded_at TEXT,
        hub_response TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        CHECK (status IN ('discovered', 'upload_pending', 'uploading', 'upload_success', 'upload_failed', 'skipped_duplicate')),
        CHECK (hub_uploaded IN (0, 1))
      );

      CREATE INDEX IF NOT EXISTS idx_videos_status ON videos(status);
      CREATE INDEX IF NOT EXISTS idx_videos_profile_url ON videos(profile_url);
      CREATE INDEX IF NOT EXISTS idx_videos_last_seen_at ON videos(last_seen_at);

      CREATE TABLE IF NOT EXISTS crawl_runs (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        profile_url TEXT NOT NULL,
        requested_limit INTEGER NOT NULL,
        fetched_count INTEGER NOT NULL DEFAULT 0,
        discovered_count INTEGER NOT NULL DEFAULT 0,
        skipped_uploaded_count INTEGER NOT NULL DEFAULT 0,
        eligible_count INTEGER NOT NULL DEFAULT 0,
        uploaded_success_count INTEGER NOT NULL DEFAULT 0,
        uploaded_failed_count INTEGER NOT NULL DEFAULT 0,
        started_at TEXT NOT NULL,
        finished_at TEXT,
        note TEXT
      );
    `);
  }

  normalizeVideoUrl(inputUrl) {
    const raw = String(inputUrl || '').trim();
    if (!raw) {
      return '';
    }

    try {
      const parsed = new URL(raw);
      parsed.hash = '';

      if (/facebook\.com$/i.test(parsed.hostname)) {
        const reelMatch = parsed.pathname.match(/\/reel\/(\d{8,20})/i);
        if (reelMatch && reelMatch[1]) {
          return `https://www.facebook.com/reel/${reelMatch[1]}`;
        }

        parsed.searchParams.delete('fbclid');
        parsed.searchParams.delete('__tn__');
        parsed.searchParams.delete('comment_id');
      }

      return parsed.toString();
    } catch (error) {
      return raw;
    }
  }

  extractVideoId(normalizedUrl) {
    const match = String(normalizedUrl || '').match(/facebook\.com\/reel\/(\d{8,20})/i);
    return match && match[1] ? match[1] : null;
  }

  sanitizeProfileUrl(input) {
    return String(input || '').trim() || null;
  }

  upsertDiscoveredVideos(profileUrl, videos = []) {
    if (!Array.isArray(videos) || videos.length === 0) {
      return [];
    }

    const now = this.nowIso();
    const safeProfileUrl = this.sanitizeProfileUrl(profileUrl);

    const upsertStmt = this.db.prepare(`
      INSERT INTO videos (
        source_platform,
        profile_url,
        original_url,
        normalized_url,
        video_id,
        title,
        status,
        hub_uploaded,
        retry_count,
        first_seen_at,
        last_seen_at,
        created_at,
        updated_at
      ) VALUES (
        'facebook',
        @profile_url,
        @original_url,
        @normalized_url,
        @video_id,
        @title,
        'discovered',
        0,
        0,
        @first_seen_at,
        @last_seen_at,
        @created_at,
        @updated_at
      )
      ON CONFLICT(normalized_url) DO UPDATE SET
        profile_url = excluded.profile_url,
        original_url = excluded.original_url,
        title = CASE
          WHEN excluded.title IS NOT NULL AND excluded.title != '' THEN excluded.title
          ELSE videos.title
        END,
        last_seen_at = excluded.last_seen_at,
        updated_at = excluded.updated_at;
    `);

    const selectStmt = this.db.prepare(
      'SELECT normalized_url, status, hub_uploaded FROM videos WHERE normalized_url = ?'
    );

    const tx = this.db.transaction((items) => {
      const rows = [];

      items.forEach((item) => {
        const originalUrl = String(item && item.url ? item.url : '').trim();
        if (!originalUrl) {
          return;
        }

        const normalizedUrl = this.normalizeVideoUrl(originalUrl);
        if (!normalizedUrl) {
          return;
        }

        const payload = {
          profile_url: safeProfileUrl,
          original_url: originalUrl,
          normalized_url: normalizedUrl,
          video_id: this.extractVideoId(normalizedUrl),
          title: String(item && item.title ? item.title : '').trim(),
          first_seen_at: now,
          last_seen_at: now,
          created_at: now,
          updated_at: now,
        };

        upsertStmt.run(payload);
        const row = selectStmt.get(normalizedUrl);
        if (row) {
          rows.push(row);
        }
      });

      return rows;
    });

    return tx(videos);
  }

  getStatusesByNormalizedUrls(normalizedUrls = []) {
    if (!Array.isArray(normalizedUrls) || normalizedUrls.length === 0) {
      return new Map();
    }

    const placeholders = normalizedUrls.map(() => '?').join(',');
    const rows = this.db
      .prepare(`SELECT normalized_url, status, hub_uploaded FROM videos WHERE normalized_url IN (${placeholders})`)
      .all(...normalizedUrls);

    return new Map(rows.map((row) => [row.normalized_url, row]));
  }

  pickEligibleVideos(profileUrl, videos = [], limit = 10) {
    const safeLimit = Math.max(1, Number(limit) || 10);
    const deduped = [];
    const seen = new Set();

    videos.forEach((item) => {
      const originalUrl = String(item && item.url ? item.url : '').trim();
      if (!originalUrl) {
        return;
      }

      const normalizedUrl = this.normalizeVideoUrl(originalUrl);
      if (!normalizedUrl || seen.has(normalizedUrl)) {
        return;
      }

      seen.add(normalizedUrl);
      deduped.push({
        url: originalUrl,
        normalized_url: normalizedUrl,
        title: String(item && item.title ? item.title : '').trim(),
      });
    });

    this.upsertDiscoveredVideos(profileUrl, deduped);

    const statusMap = this.getStatusesByNormalizedUrls(deduped.map((item) => item.normalized_url));
    const skippedUploaded = [];
    const eligible = [];

    deduped.forEach((item) => {
      const statusRow = statusMap.get(item.normalized_url);
      const alreadyUploaded = Boolean(
        statusRow && (statusRow.hub_uploaded === 1 || statusRow.status === 'upload_success')
      );

      if (alreadyUploaded) {
        skippedUploaded.push(item.url);
        return;
      }

      if (eligible.length < safeLimit) {
        eligible.push(item.url);
      }
    });

    return {
      links: eligible,
      skippedUploaded,
      fetched_count: deduped.length,
      eligible_count: eligible.length,
    };
  }

  markUploadPending(profileUrl, video) {
    const originalUrl = String(video && video.url ? video.url : '').trim();
    if (!originalUrl) {
      return;
    }

    const normalizedUrl = this.normalizeVideoUrl(originalUrl);
    if (!normalizedUrl) {
      return;
    }

    const now = this.nowIso();
    this.upsertDiscoveredVideos(profileUrl, [{ url: originalUrl, title: video.title || '' }]);

    this.db.prepare(`
      UPDATE videos
      SET
        status = CASE
          WHEN status = 'upload_success' THEN status
          ELSE 'uploading'
        END,
        last_attempt_at = ?,
        last_error = NULL,
        updated_at = ?
      WHERE normalized_url = ?;
    `).run(now, now, normalizedUrl);
  }

  markUploadSuccess(video, hubResponse = null) {
    const originalUrl = String(video && video.url ? video.url : '').trim();
    if (!originalUrl) {
      return;
    }

    const normalizedUrl = this.normalizeVideoUrl(originalUrl);
    if (!normalizedUrl) {
      return;
    }

    const now = this.nowIso();
    const responseText = hubResponse ? JSON.stringify(hubResponse) : null;

    this.db.prepare(`
      UPDATE videos
      SET
        status = 'upload_success',
        hub_uploaded = 1,
        uploaded_at = ?,
        last_attempt_at = ?,
        last_error = NULL,
        hub_response = ?,
        updated_at = ?
      WHERE normalized_url = ?;
    `).run(now, now, responseText, now, normalizedUrl);
  }

  markUploadFailed(video, errorMessage) {
    const originalUrl = String(video && video.url ? video.url : '').trim();
    if (!originalUrl) {
      return;
    }

    const normalizedUrl = this.normalizeVideoUrl(originalUrl);
    if (!normalizedUrl) {
      return;
    }

    const now = this.nowIso();
    const message = String(errorMessage || '').trim().slice(0, 5000) || 'Loi khong xac dinh.';

    this.db.prepare(`
      UPDATE videos
      SET
        status = 'upload_failed',
        hub_uploaded = 0,
        retry_count = retry_count + 1,
        last_error = ?,
        last_attempt_at = ?,
        updated_at = ?
      WHERE normalized_url = ?;
    `).run(message, now, now, normalizedUrl);
  }

  isUploadSuccess(videoUrl) {
    const normalizedUrl = this.normalizeVideoUrl(videoUrl);
    if (!normalizedUrl) {
      return false;
    }

    const row = this.db
      .prepare('SELECT status, hub_uploaded FROM videos WHERE normalized_url = ?')
      .get(normalizedUrl);

    if (!row) {
      return false;
    }

    return row.hub_uploaded === 1 || row.status === 'upload_success';
  }

  createCrawlRun(profileUrl, requestedLimit, note = '') {
    const now = this.nowIso();
    const stmt = this.db.prepare(`
      INSERT INTO crawl_runs (
        profile_url,
        requested_limit,
        started_at,
        note
      ) VALUES (?, ?, ?, ?);
    `);

    const result = stmt.run(
      this.sanitizeProfileUrl(profileUrl) || '',
      Math.max(1, Number(requestedLimit) || 1),
      now,
      String(note || '').trim() || null
    );

    return result.lastInsertRowid;
  }

  finishCrawlRun(runId, stats = {}) {
    if (!runId) {
      return;
    }

    const now = this.nowIso();
    this.db.prepare(`
      UPDATE crawl_runs
      SET
        fetched_count = ?,
        discovered_count = ?,
        skipped_uploaded_count = ?,
        eligible_count = ?,
        uploaded_success_count = ?,
        uploaded_failed_count = ?,
        finished_at = ?
      WHERE id = ?;
    `).run(
      Math.max(0, Number(stats.fetched_count) || 0),
      Math.max(0, Number(stats.discovered_count) || 0),
      Math.max(0, Number(stats.skipped_uploaded_count) || 0),
      Math.max(0, Number(stats.eligible_count) || 0),
      Math.max(0, Number(stats.uploaded_success_count) || 0),
      Math.max(0, Number(stats.uploaded_failed_count) || 0),
      now,
      Number(runId)
    );
  }

  getOverviewStats() {
    const totals = this.db.prepare(`
      SELECT
        COUNT(*) AS total_videos,
        SUM(CASE WHEN status = 'upload_success' THEN 1 ELSE 0 END) AS upload_success,
        SUM(CASE WHEN status = 'upload_failed' THEN 1 ELSE 0 END) AS upload_failed,
        SUM(CASE WHEN status = 'uploading' THEN 1 ELSE 0 END) AS uploading,
        SUM(CASE WHEN status = 'discovered' THEN 1 ELSE 0 END) AS discovered,
        SUM(CASE WHEN status = 'upload_pending' THEN 1 ELSE 0 END) AS upload_pending,
        SUM(CASE WHEN hub_uploaded = 1 THEN 1 ELSE 0 END) AS hub_uploaded_total
      FROM videos;
    `).get();

    const latestRuns = this.db.prepare(`
      SELECT
        id,
        profile_url,
        requested_limit,
        fetched_count,
        skipped_uploaded_count,
        eligible_count,
        uploaded_success_count,
        uploaded_failed_count,
        started_at,
        finished_at
      FROM crawl_runs
      ORDER BY id DESC
      LIMIT 10;
    `).all();

    return {
      totals: {
        total_videos: Number(totals && totals.total_videos) || 0,
        upload_success: Number(totals && totals.upload_success) || 0,
        upload_failed: Number(totals && totals.upload_failed) || 0,
        uploading: Number(totals && totals.uploading) || 0,
        discovered: Number(totals && totals.discovered) || 0,
        upload_pending: Number(totals && totals.upload_pending) || 0,
        hub_uploaded_total: Number(totals && totals.hub_uploaded_total) || 0,
      },
      latest_runs: latestRuns,
    };
  }
}

module.exports = new VideoStoreService();
