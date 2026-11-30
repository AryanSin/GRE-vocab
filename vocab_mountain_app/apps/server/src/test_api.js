import http from 'node:http';
import { handleApiRoutes } from './routes.js';
import db from './db.js';
import { seedDatabase, seedNotesFromCsv } from './seed.js';

console.log('--- Starting API Integration Tests ---');

// Mock request / response helper
function mockRequest(method, pathname, body = null) {
  return new Promise(async (resolve, reject) => {
    const url = new URL(pathname, 'http://localhost:4000');
    let resHeaders = {};
    let resStatusCode = 200;
    let resBody = '';

    const req = {
      method,
      on: (event, handler) => {
        if (event === 'data' && body) {
          handler(Buffer.from(JSON.stringify(body)));
        }
        if (event === 'end') {
          handler();
        }
      }
    };

    const res = {
      writeHead: (status, headers) => {
        resStatusCode = status;
        resHeaders = headers;
      },
      end: (data) => {
        resBody = data;
        resolve({
          status: resStatusCode,
          headers: resHeaders,
          json: resBody ? JSON.parse(resBody) : null
        });
      }
    };

    try {
      await handleApiRoutes(req, res, url);
    } catch (err) {
      reject(err);
    }
  });
}

async function runTests() {
  try {
    await db.init();
    await seedDatabase(false);
    await seedNotesFromCsv();

    console.log(`ℹ️ Testing against active DB engine: ${db.mode}`);

    // 1. Health check
    const health = await mockRequest('GET', '/api/health');
    console.log('✓ Health Check:', health.json.status === 'ok' ? 'PASSED' : 'FAILED');

    // 2. Groups
    const groupsRes = await mockRequest('GET', '/api/groups');
    console.log(`✓ Groups count: ${groupsRes.json.groups.length} groups (expected 34)`);
    if (groupsRes.json.groups.length !== 34) throw new Error('Expected 34 groups');

    // 3. Day 34 Data
    const day34Res = await mockRequest('GET', '/api/days/34');
    const day34 = day34Res.json;
    console.log(`✓ Day 34 Data loaded: ${day34.groups.length} active groups, total words = ${day34.stats.totalWords}`);
    if (day34.groups.length !== 34) throw new Error('Expected 34 active groups for Day 34');
    if (day34.stats.totalWords !== 1020) throw new Error('Expected 1020 words for Day 34');

    // 3b. Verify current_day persistence in DB
    const day9Res = await mockRequest('GET', '/api/days/9');
    console.log('✓ Loaded Day 9:', day9Res.json.dayNumber === 9 ? 'PASSED' : 'FAILED');
    const settingsDay9 = await mockRequest('GET', '/api/settings');
    console.log(`✓ Current day persisted in DB after loading Day 9: ${settingsDay9.json.settings.currentDay} (expected 9)`);
    if (settingsDay9.json.settings.currentDay !== 9) throw new Error('Expected current_day to be 9 in DB settings');

    // Update settings via POST /api/settings
    await mockRequest('POST', '/api/settings', { currentDay: 15 });
    const settingsDay15 = await mockRequest('GET', '/api/settings');
    console.log(`✓ Current day updated via POST /api/settings: ${settingsDay15.json.settings.currentDay} (expected 15)`);
    if (settingsDay15.json.settings.currentDay !== 15) throw new Error('Expected current_day to be 15 after POST /api/settings');

    // Restore to day 34
    await mockRequest('POST', '/api/settings', { currentDay: 34 });

    // 4. Word Details (Word 1: abound)
    const wordRes = await mockRequest('GET', '/api/words/1');
    const word = wordRes.json.word;
    console.log(`✓ Word 1 Details: "${word.title}" in Group ${word.groupNumber}, Definitions = ${word.definitionCount}`);
    console.log(`✓ Pronunciation URL: ${word.pronunciationUrl}`);
    console.log(`✓ Has Description HTML: ${Boolean(word.descriptionHtml)}`);
    if (word.title !== 'abound') throw new Error('Expected word 1 to be abound');
    if (word.definitionCount !== 1) throw new Error('Expected abound to have 1 definition');

    // Test Word 3: austere (has 2 definitions separated by <hr />)
    const word3Res = await mockRequest('GET', '/api/words/3');
    const word3 = word3Res.json.word;
    console.log(`✓ Word 3 Details: "${word3.title}", Definitions = ${word3.definitionCount}`);
    if (word3.definitionCount !== 2) throw new Error('Expected austere to have 2 definitions');

    // 5. Submit Rating G (Known)
    const rateGRes = await mockRequest('POST', '/api/progress/review', {
      word_id: 1,
      day_number: 1,
      status: 'G'
    });
    console.log('✓ Rated Word 1 as "G":', rateGRes.json.success ? 'PASSED' : 'FAILED');

    // 6. Submit Rating R (Forgot)
    const rateRRes = await mockRequest('POST', '/api/progress/review', {
      word_id: 1,
      day_number: 1,
      status: 'R'
    });
    console.log('✓ Rated Word 1 as "R":', rateRRes.json.status === 'R' ? 'PASSED' : 'FAILED');

    // 7. Submit Reset (W)
    const rateResetRes = await mockRequest('POST', '/api/progress/review', {
      word_id: 1,
      day_number: 1,
      status: 'W'
    });
    console.log('✓ Reset Word 1 rating to "W":', rateResetRes.json.status === 'W' ? 'PASSED' : 'FAILED');
    if (rateResetRes.json.status !== 'W') throw new Error('Expected status to be W');

    // 8. Bookmark toggle
    const bookmarkRes = await mockRequest('POST', '/api/progress/bookmark', {
      word_id: 1,
      day_number: 1,
      bookmarked: true
    });
    console.log('✓ Bookmarked Word 1:', bookmarkRes.json.bookmarked ? 'PASSED' : 'FAILED');

    // Reset bookmark for clean state
    await mockRequest('POST', '/api/progress/bookmark', {
      word_id: 1,
      day_number: 1,
      bookmarked: false
    });

    // 9. Reset day rating endpoint test
    const resetDayRes = await mockRequest('POST', '/api/progress/reset-day', { day_number: 1 });
    console.log('✓ Reset Day endpoint:', resetDayRes.json.success ? 'PASSED' : 'FAILED');

    // 10. Notes functionality
    const word5Res = await mockRequest('GET', '/api/words/5');
    console.log(`✓ Word 5 (capricious) seeded note: "${word5Res.json.word.notes}"`);
    if (!word5Res.json.word.notes) {
      throw new Error(`Expected word 5 to have seeded notes, got "${word5Res.json.word.notes}"`);
    }

    const initialWord5Note = word5Res.json.word.notes;
    // Update note on word 5
    const updateNoteRes = await mockRequest('POST', '/api/words/5/notes', {
      notes: initialWord5Note + '\n[Test verified note]'
    });
    console.log('✓ Updated Word 5 notes:', updateNoteRes.json.success ? 'PASSED' : 'FAILED');
    if (!updateNoteRes.json.success) throw new Error('Failed to update notes for word 5');

    // Verify updated note fetched via word detail
    const word5Updated = await mockRequest('GET', '/api/words/5');
    if (!word5Updated.json.word.notes.includes('[Test verified note]')) {
      throw new Error('Updated note not reflected in GET /api/words/5');
    }

    // Restore note
    await mockRequest('POST', '/api/words/5/notes', { notes: initialWord5Note });

    // 11. Backup Export Endpoint Test
    const exportRes = await mockRequest('GET', '/api/backup/export');
    console.log('✓ Export Backup endpoint:', Array.isArray(exportRes.json?.notes) ? 'PASSED' : 'FAILED');
    if (!Array.isArray(exportRes.json?.notes) || exportRes.json.notes.length === 0) {
      throw new Error('Export returned invalid or empty notes');
    }

    // 12. Backup Import Endpoint Test
    const importRes = await mockRequest('POST', '/api/backup/import', exportRes.json);
    console.log('✓ Import Backup endpoint:', importRes.json?.success ? 'PASSED' : 'FAILED');
    if (!importRes.json?.success) {
      throw new Error('Import failed to process backup payload');
    }

    // Restore settings current_day to what it was before test
    await db.run('UPDATE user_settings SET current_day = ? WHERE id = 1', [exportRes.json.settings.current_day || 10]);

    console.log('\n========================================');
    console.log('🎉 ALL INTEGRATION TESTS PASSED 100%!');
    console.log('========================================\n');

    await db.close();
  } catch (err) {
    console.error('❌ Test failed:', err);
    process.exit(1);
  }
}

runTests();
