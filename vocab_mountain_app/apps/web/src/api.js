// Client API integration with local backend

const BASE_URL = window.location.origin;

export const api = {
  async fetchDayData(dayNumber) {
    const res = await fetch(`${BASE_URL}/api/days/${dayNumber}`);
    if (!res.ok) throw new Error(`Failed to load day ${dayNumber}`);
    return await res.json();
  },

  async submitReview(wordId, dayNumber, status) {
    const res = await fetch(`${BASE_URL}/api/progress/review`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ word_id: wordId, day_number: dayNumber, status })
    });
    if (!res.ok) throw new Error('Failed to update review status');
    return await res.json();
  },

  async toggleBookmark(wordId, dayNumber, bookmarked) {
    const res = await fetch(`${BASE_URL}/api/progress/bookmark`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ word_id: wordId, day_number: dayNumber, bookmarked })
    });
    if (!res.ok) throw new Error('Failed to update bookmark');
    return await res.json();
  },

  async resetDay(dayNumber) {
    const res = await fetch(`${BASE_URL}/api/progress/reset-day`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ day_number: dayNumber })
    });
    if (!res.ok) throw new Error('Failed to reset day');
    return await res.json();
  },

  async resetAll() {
    const res = await fetch(`${BASE_URL}/api/progress/reset-all`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({})
    });
    if (!res.ok) throw new Error('Failed to reset all ratings');
    return await res.json();
  },

  async fetchSettings() {
    const res = await fetch(`${BASE_URL}/api/settings`);
    if (!res.ok) throw new Error('Failed to load settings');
    return await res.json();
  },

  async updateSettings(settings) {
    const res = await fetch(`${BASE_URL}/api/settings`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(settings)
    });
    if (!res.ok) throw new Error('Failed to save settings');
    return await res.json();
  },

  async fetchWordDetails(wordId) {
    const res = await fetch(`${BASE_URL}/api/words/${wordId}`);
    if (!res.ok) throw new Error('Failed to load word details');
    return await res.json();
  },

  async saveWordNotes(wordId, notes) {
    const res = await fetch(`${BASE_URL}/api/words/${wordId}/notes`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ notes })
    });
    if (!res.ok) throw new Error('Failed to save notes');
    return await res.json();
  },

  getExportBackupUrl() {
    return `${BASE_URL}/api/backup/export`;
  },

  async importBackup(data) {
    const res = await fetch(`${BASE_URL}/api/backup/import`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data)
    });
    if (!res.ok) throw new Error('Failed to import backup data');
    return await res.json();
  }
};

