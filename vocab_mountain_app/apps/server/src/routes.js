import db from './db.js';
import { exportData, importData } from './backup.js';

export async function handleApiRoutes(req, res, url) {
  const method = req.method;
  const pathname = url.pathname;

  // Helper to send JSON responses
  const sendJson = (data, statusCode = 200) => {
    res.writeHead(statusCode, {
      'Content-Type': 'application/json',
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    });
    res.end(JSON.stringify(data));
  };

  // Helper to parse JSON body
  const readBody = () => {
    return new Promise((resolve, reject) => {
      let body = '';
      req.on('data', chunk => {
        body += chunk.toString();
      });
      req.on('end', () => {
        try {
          resolve(body ? JSON.parse(body) : {});
        } catch (e) {
          reject(e);
        }
      });
      req.on('error', reject);
    });
  };

  // OPTIONS preflight
  if (method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    });
    return res.end();
  }

  try {
    // 1. Health check
    if (method === 'GET' && pathname === '/api/health') {
      return sendJson({ status: 'ok', db: db.mode, time: new Date().toISOString() });
    }

    // 2. All Groups
    if (method === 'GET' && pathname === '/api/groups') {
      const groups = await db.query(`
        SELECT g.id, g.group_number, g.title, g.slug, g.test_url, COUNT(w.id) as word_count
        FROM groups g
        LEFT JOIN words w ON g.id = w.group_id
        GROUP BY g.id, g.group_number, g.title, g.slug, g.test_url
        ORDER BY g.group_number ASC
      `);
      return sendJson({ groups });
    }

    // 3. Day view (e.g. /api/days/8)
    const dayMatch = pathname.match(/^\/api\/days\/(\d+)$/);
    if (method === 'GET' && dayMatch) {
      const day = parseInt(dayMatch[1], 10);
      if (day < 1 || day > 34) {
        return sendJson({ error: 'Day must be between 1 and 34' }, 400);
      }

      // Persist current day in user_settings table
      await db.run('UPDATE user_settings SET current_day = ?, updated_at = CURRENT_TIMESTAMP WHERE id = 1', [day]);

      // Get active groups for day (groups 1..day)
      const groups = await db.query(`
        SELECT * FROM groups
        WHERE group_number <= ?
        ORDER BY group_number ASC
      `, [day]);

      // For each group, get words with reviews for this day and previous day
      const groupData = await Promise.all(groups.map(async g => {
        const words = await db.query(`
          SELECT 
            w.id,
            w.group_id as "groupId",
            w.group_number as "groupNumber",
            w.title,
            w.slug,
            w.pronunciation_url as "pronunciationUrl",
            w.tooltip,
            w.description_html as "descriptionHtml",
            w.order_index as "orderIndex",
            COALESCE(w.notes, '') as notes,
            COALESCE(r.status, 'W') as status,
            COALESCE(r.bookmarked, false) as bookmarked,
            COALESCE(r.review_count, 0) as "reviewCount",
            COALESCE(prev_r.status, 'W') as "prevDayStatus"
          FROM words w
          LEFT JOIN word_reviews r ON w.id = r.word_id AND r.day_number = ?
          LEFT JOIN word_reviews prev_r ON w.id = prev_r.word_id AND prev_r.day_number = ?
          WHERE w.group_number = ?
          ORDER BY w.order_index ASC
        `, [day, day - 1, g.group_number]);

        return {
          group: {
            id: g.id,
            groupNumber: g.group_number,
            title: g.title,
            slug: g.slug,
            testUrl: g.test_url,
          },
          words: words.map(w => {
            const defMatches = w.descriptionHtml ? w.descriptionHtml.match(/<hr/gi) : null;
            const definitionCount = defMatches ? defMatches.length + 1 : 1;
            return {
              ...w,
              definitionCount,
              bookmarked: Boolean(w.bookmarked)
            };
          })
        };
      }));

      // Compute stats for current day
      const totalWords = day * 30;
      const statsQuery = await db.get(`
        SELECT 
          SUM(CASE WHEN r.status = 'G' THEN 1 ELSE 0 END) as known,
          SUM(CASE WHEN r.status = 'R' THEN 1 ELSE 0 END) as to_review
        FROM words w
        LEFT JOIN word_reviews r ON w.id = r.word_id AND r.day_number = ?
        WHERE w.group_number <= ?
      `, [day, day]);

      const known = Number(statsQuery?.known || 0);
      const toReview = Number(statsQuery?.to_review || 0);
      const graded = known + toReview;
      const left = Math.max(0, totalWords - graded);
      const gradedPercentage = totalWords > 0 ? Math.round((graded / totalWords) * 100) : 0;

      const stats = {
        dayNumber: day,
        totalWords,
        known,
        toReview,
        left,
        graded,
        gradedPercentage
      };

      const settings = (await db.get('SELECT * FROM user_settings WHERE id = 1')) || {
        current_day: day,
        filter_show: 'all',
        filter_order: 'default',
        close_def_on_nav: 0,
        center_def: 1,
        show_prev_color: 1,
        auto_advance: 1
      };

      return sendJson({
        dayNumber: day,
        totalGroups: 34,
        stats,
        groups: groupData,
        settings: {
          currentDay: settings.current_day,
          filterShow: settings.filter_show,
          filterOrder: settings.filter_order,
          closeDefOnNav: Boolean(settings.close_def_on_nav),
          centerDef: Boolean(settings.center_def),
          showPrevColor: Boolean(settings.show_prev_color),
          autoAdvance: Boolean(settings.auto_advance),
        }
      });
    }

    // 4. Single word details (e.g. /api/words/1)
    const wordMatch = pathname.match(/^\/api\/words\/(\d+)$/);
    if (method === 'GET' && wordMatch) {
      const wordId = parseInt(wordMatch[1], 10);
      const word = await db.get(`
        SELECT 
          id,
          group_id as "groupId",
          group_number as "groupNumber",
          title,
          slug,
          pronunciation_url as "pronunciationUrl",
          tooltip,
          description_html as "descriptionHtml",
          order_index as "orderIndex",
          COALESCE(notes, '') as notes
        FROM words
        WHERE id = ?
      `, [wordId]);

      if (!word) return sendJson({ error: 'Word not found' }, 404);
      const defMatches = word.descriptionHtml ? word.descriptionHtml.match(/<hr/gi) : null;
      word.definitionCount = defMatches ? defMatches.length + 1 : 1;
      return sendJson({ word });
    }

    // 4b. Update notes for a word (e.g. POST /api/words/1/notes)
    const notesMatch = pathname.match(/^\/api\/words\/(\d+)\/notes$/);
    if (method === 'POST' && notesMatch) {
      const wordId = parseInt(notesMatch[1], 10);
      const body = await readBody();
      const notes = typeof body.notes === 'string' ? body.notes : '';
      await db.run('UPDATE words SET notes = ? WHERE id = ?', [notes, wordId]);
      return sendJson({ success: true, wordId, notes });
    }

    // 5. Submit or reset review rating
    if (method === 'POST' && pathname === '/api/progress/review') {
      const body = await readBody();
      const { word_id, day_number, status } = body;
      if (!word_id || !day_number || !status) {
        return sendJson({ error: 'Missing word_id, day_number, or status' }, 400);
      }

      const normalizedStatus = (status === 'NONE' || status === 'W') ? 'W' : status;
      if (!['G', 'R', 'W'].includes(normalizedStatus)) {
        return sendJson({ error: 'Status must be G, R, or W' }, 400);
      }

      // Check if existing record exists
      const existing = await db.get(`
        SELECT * FROM word_reviews WHERE word_id = ? AND day_number = ?
      `, [word_id, day_number]);

      let reviewResult;
      if (existing) {
        reviewResult = await db.run(`
          UPDATE word_reviews
          SET status = ?,
              review_count = review_count + 1,
              updated_at = CURRENT_TIMESTAMP
          WHERE word_id = ? AND day_number = ?
        `, [normalizedStatus, word_id, day_number]);
      } else {
        reviewResult = await db.run(`
          INSERT INTO word_reviews (word_id, day_number, status, review_count)
          VALUES (?, ?, ?, 1)
        `, [word_id, day_number, normalizedStatus]);
      }

      // Recalculate stats for day
      const totalWords = day_number * 30;
      const statsQuery = await db.get(`
        SELECT 
          SUM(CASE WHEN r.status = 'G' THEN 1 ELSE 0 END) as known,
          SUM(CASE WHEN r.status = 'R' THEN 1 ELSE 0 END) as to_review
        FROM words w
        LEFT JOIN word_reviews r ON w.id = r.word_id AND r.day_number = ?
        WHERE w.group_number <= ?
      `, [day_number, day_number]);

      const known = Number(statsQuery?.known || 0);
      const toReview = Number(statsQuery?.to_review || 0);
      const graded = known + toReview;
      const left = Math.max(0, totalWords - graded);
      const gradedPercentage = totalWords > 0 ? Math.round((graded / totalWords) * 100) : 0;

      return sendJson({
        success: true,
        wordId: word_id,
        dayNumber: day_number,
        status: normalizedStatus,
        stats: {
          dayNumber: day_number,
          totalWords,
          known,
          toReview,
          left,
          graded,
          gradedPercentage
        }
      });
    }

    // 6. Bookmark word
    if (method === 'POST' && pathname === '/api/progress/bookmark') {
      const body = await readBody();
      const { word_id, day_number, bookmarked } = body;
      if (!word_id || !day_number) {
        return sendJson({ error: 'Missing word_id or day_number' }, 400);
      }

      const bookmarkVal = bookmarked ? true : false;
      const existing = await db.get(`
        SELECT * FROM word_reviews WHERE word_id = ? AND day_number = ?
      `, [word_id, day_number]);

      if (existing) {
        await db.run(`
          UPDATE word_reviews
          SET bookmarked = ?, updated_at = CURRENT_TIMESTAMP
          WHERE word_id = ? AND day_number = ?
        `, [bookmarkVal, word_id, day_number]);
      } else {
        await db.run(`
          INSERT INTO word_reviews (word_id, day_number, status, bookmarked)
          VALUES (?, ?, 'W', ?)
        `, [word_id, day_number, bookmarkVal]);
      }

      return sendJson({ success: true, wordId: word_id, bookmarked: Boolean(bookmarkVal) });
    }

    // 7. Reset all reviews for a given day
    const resetMatch = pathname.match(/^\/api\/progress\/reset-day(?:\/(\d+))?$/);
    if (method === 'POST' && resetMatch) {
      const body = await readBody();
      const day = parseInt(resetMatch[1] || body.day_number, 10);
      if (!day) return sendJson({ error: 'Missing day_number' }, 400);

      await db.run(`
        UPDATE word_reviews
        SET status = 'W', updated_at = CURRENT_TIMESTAMP
        WHERE day_number = ?
      `, [day]);

      const totalWords = day * 30;
      return sendJson({
        success: true,
        stats: {
          dayNumber: day,
          totalWords,
          known: 0,
          toReview: 0,
          left: totalWords,
          graded: 0,
          gradedPercentage: 0
        }
      });
    }

    // 8. Reset everything - completely erase all color and review data across all days & groups
    if (method === 'POST' && pathname === '/api/progress/reset-all') {
      await readBody();
      await db.run(`DELETE FROM word_reviews;`);
      try {
        await db.run(`DELETE FROM sqlite_sequence WHERE name = 'word_reviews';`);
      } catch (e) {
        // Ignored in PostgreSQL
      }
      return sendJson({
        success: true,
        message: 'All review and color data completely erased. Pristine fresh state restored.'
      });
    }

    // 9. User Settings
    if (method === 'GET' && pathname === '/api/settings') {
      const settings = (await db.get('SELECT * FROM user_settings WHERE id = 1')) || {};
      return sendJson({
        settings: {
          currentDay: settings.current_day || 34,
          filterShow: settings.filter_show || 'all',
          filterOrder: settings.filter_order || 'default',
          closeDefOnNav: Boolean(settings.close_def_on_nav),
          centerDef: Boolean(settings.center_def),
          showPrevColor: Boolean(settings.show_prev_color),
          autoAdvance: Boolean(settings.auto_advance),
        }
      });
    }

    if (method === 'POST' && pathname === '/api/settings') {
      const body = await readBody();
      const { currentDay, filterShow, filterOrder, closeDefOnNav, centerDef, showPrevColor, autoAdvance } = body;

      await db.run(`
        UPDATE user_settings
        SET current_day = COALESCE(?, current_day),
            filter_show = COALESCE(?, filter_show),
            filter_order = COALESCE(?, filter_order),
            close_def_on_nav = COALESCE(?, close_def_on_nav),
            center_def = COALESCE(?, center_def),
            show_prev_color = COALESCE(?, show_prev_color),
            auto_advance = COALESCE(?, auto_advance),
            updated_at = CURRENT_TIMESTAMP
        WHERE id = 1
      `, [
        currentDay !== undefined ? currentDay : null,
        filterShow !== undefined ? filterShow : null,
        filterOrder !== undefined ? filterOrder : null,
        closeDefOnNav !== undefined ? (closeDefOnNav ? true : false) : null,
        centerDef !== undefined ? (centerDef ? true : false) : null,
        showPrevColor !== undefined ? (showPrevColor ? true : false) : null,
        autoAdvance !== undefined ? (autoAdvance ? true : false) : null,
      ]);

      return sendJson({ success: true });
    }

    // 10. Backup & Restore Endpoints
    if (method === 'GET' && pathname === '/api/backup/export') {
      const data = await exportData();
      const filename = `vocab_mountain_backup_${new Date().toISOString().slice(0, 10)}.json`;
      res.writeHead(200, {
        'Content-Type': 'application/json',
        'Content-Disposition': `attachment; filename="${filename}"`,
        'Access-Control-Allow-Origin': '*',
      });
      return res.end(JSON.stringify(data, null, 2));
    }

    if (method === 'POST' && pathname === '/api/backup/import') {
      const body = await readBody();
      const result = await importData(body);
      return sendJson(result);
    }

    // Fallback 404 for unknown API route
    sendJson({ error: 'Endpoint not found' }, 404);
  } catch (err) {
    console.error(`API Error handling ${method} ${pathname}:`, err);
    sendJson({ error: err.message }, 500);
  }
}
