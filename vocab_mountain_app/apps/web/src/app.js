import { api } from './api.js';
import { audioEngine } from './audio.js';
import { setupKeyboardNavigation } from './keyboard.js';

class VocabMountainApp {
  constructor() {
    this.dayNumber = 34;
    this.activeGroupIndex = 0;
    this.activeWordIndex = 0;
    this.groups = [];
    this.stats = {
      dayNumber: 34,
      totalWords: 1020,
      known: 0,
      toReview: 0,
      left: 1020,
      graded: 0,
      gradedPercentage: 0
    };
    this.settings = {
      currentDay: 34,
      filterShow: 'all',
      filterOrder: 'default',
      closeDefOnNav: false,
      centerDef: true,
      showPrevColor: true,
      autoAdvance: true
    };
    this.modalWord = null;
    this.showOptionsModal = false;
    this.showHelpModal = false;
    this.activeTab = 'mountain';
    this.flashcardIndex = 0;
    this.flashcardFlipped = false;
    this.audioPlaying = false;
    this.groupWordOrders = {};
    this.savedScrollLeft = 0;
    this.savedScrollTop = 0;

    this.init();
  }

  async init() {
    this.bindEvents();
    try {
      const settingsData = await api.fetchSettings();
      if (settingsData && settingsData.settings && settingsData.settings.currentDay) {
        this.dayNumber = settingsData.settings.currentDay;
        this.settings = { ...this.settings, ...settingsData.settings };
      }
    } catch (e) {
      console.warn('Could not fetch initial settings, using default day:', e);
    }
    await this.loadDay(this.dayNumber);
    this.setupKeyboard();
    this.render();
  }

  setupKeyboard() {
    setupKeyboardNavigation({
      onNavigate: (dir) => this.handleNavigate(dir),
      onRateKnown: () => this.rateActiveWord('G'),
      onRateForgot: () => this.rateActiveWord('R'),
      onResetRating: () => this.rateActiveWord('W'),
      onToggleDefinition: () => this.toggleDefinition(),
      onSpeak: () => this.speakActiveWord(),
      onToggleBookmark: () => this.toggleBookmarkActiveWord(),
      onCloseModal: () => this.closeAllModals(),
      isModalOpen: () => Boolean(this.modalWord || this.showOptionsModal || this.showHelpModal)
    });
  }

  bindEvents() {
    window.addEventListener('resize', () => this.ensureSelectionVisible());
  }

  async loadDay(day) {
    try {
      this.dayNumber = day;
      this.settings.currentDay = day;
      api.updateSettings({ currentDay: day }).catch(e => console.warn('Could not persist currentDay:', e));

      const data = await api.fetchDayData(day);
      this.groups = data.groups || [];
      this.stats = data.stats || this.stats;
      if (data.settings) {
        this.settings = { ...this.settings, ...data.settings, currentDay: day };
      }

      // Clamp selection bounds
      if (this.activeGroupIndex >= this.groups.length) {
        this.activeGroupIndex = Math.max(0, this.groups.length - 1);
      }
      const currentGroupWords = this.getActiveGroupWords();
      if (this.activeWordIndex >= currentGroupWords.length) {
        this.activeWordIndex = Math.max(0, currentGroupWords.length - 1);
      }

      this.render();
    } catch (err) {
      console.error('Failed to load day data:', err);
      this.showToast('Failed to load day data. Check server connection.');
    }
  }

  getActiveGroupWords(groupIndex = this.activeGroupIndex) {
    const currentGroup = this.groups[groupIndex];
    if (!currentGroup || !currentGroup.words) return [];
    const groupNum = currentGroup.group ? currentGroup.group.groupNumber : (currentGroup.words[0] ? currentGroup.words[0].groupNumber : null);
    return this.filterWords(currentGroup.words, groupNum);
  }

  getActiveWord() {
    const words = this.getActiveGroupWords();
    if (!words || words.length === 0) return null;
    if (this.activeWordIndex >= words.length) {
      this.activeWordIndex = Math.max(0, words.length - 1);
    }
    return words[this.activeWordIndex] || null;
  }

  updateGridSelectionVisual() {
    document.querySelectorAll('.word-pill.active-selection').forEach(p => p.classList.remove('active-selection'));
    const pill = document.querySelector(`.word-pill[data-group-idx="${this.activeGroupIndex}"][data-word-idx="${this.activeWordIndex}"]`);
    if (pill) {
      pill.classList.add('active-selection');
    }
  }

  updateWordStatusVisual(word) {
    const pill = document.querySelector(`.word-pill[data-word-id="${word.id}"]`);
    if (!pill) return;

    pill.classList.remove('status-G', 'status-R', 'status-W', 'status-NONE', 'prev-day-tint');

    let statusClass = `status-${word.status}`;
    const isUnset = word.status === 'W' || word.status === 'NONE';
    if (isUnset && this.settings.showPrevColor && word.prevDayStatus && word.prevDayStatus !== 'W' && word.prevDayStatus !== 'NONE') {
      pill.classList.add(`status-${word.prevDayStatus}`, 'prev-day-tint');
    } else {
      pill.classList.add(statusClass);
    }
  }

  updateWordBookmarkVisual(word) {
    const pill = document.querySelector(`.word-pill[data-word-id="${word.id}"]`);
    if (pill) {
      const badgesBlock = pill.querySelector('.word-badges-block');
      if (badgesBlock) {
        let bmark = badgesBlock.querySelector('.bookmark-icon');
        if (word.bookmarked) {
          if (!bmark) {
            const span = document.createElement('span');
            span.className = 'bookmark-icon';
            span.textContent = '★';
            badgesBlock.appendChild(span);
          }
        } else if (bmark) {
          bmark.remove();
        }
      }
    }

    const btn = document.getElementById('btnModalBookmark');
    if (btn) {
      if (word.bookmarked) {
        btn.classList.add('active');
        btn.textContent = '★ Bookmarked';
      } else {
        btn.classList.remove('active');
        btn.textContent = '☆ Bookmark (B)';
      }
    }
  }

  updateAudioButtonsVisual(isPlaying) {
    const modalBtn = document.getElementById('btnModalSpeak');
    if (modalBtn) {
      if (isPlaying) {
        modalBtn.classList.add('active');
        modalBtn.textContent = '🔊 Playing...';
      } else {
        modalBtn.classList.remove('active');
        modalBtn.textContent = '🔊 Speak (S)';
      }
    }
  }

  handleNavigate(direction) {
    if (this.groups.length === 0) return;

    if (direction === 'up') {
      if (this.activeWordIndex > 0) {
        this.activeWordIndex--;
      }
    } else if (direction === 'down') {
      const words = this.getActiveGroupWords();
      if (this.activeWordIndex < words.length - 1) {
        this.activeWordIndex++;
      }
    } else if (direction === 'left') {
      if (this.activeGroupIndex > 0) {
        this.activeGroupIndex--;
        const words = this.getActiveGroupWords();
        if (this.activeWordIndex >= words.length) {
          this.activeWordIndex = Math.max(0, words.length - 1);
        }
      }
    } else if (direction === 'right') {
      if (this.activeGroupIndex < this.groups.length - 1) {
        this.activeGroupIndex++;
        const words = this.getActiveGroupWords();
        if (this.activeWordIndex >= words.length) {
          this.activeWordIndex = Math.max(0, words.length - 1);
        }
      }
    }

    this.updateGridSelectionVisual();

    if (this.modalWord) {
      if (this.settings.closeDefOnNav) {
        this.closeAllModals();
      } else {
        this.modalWord = this.getActiveWord();
        this.renderModalsOnly();
      }
    }

    this.ensureSelectionVisible();
  }

  async rateActiveWord(status) {
    const word = this.modalWord || this.getActiveWord();
    if (!word) return;

    const previousStatus = word.status;
    word.status = status;

    // Immediately update DOM without re-rendering grid
    this.updateWordStatusVisual(word);
    this.recalculateStats();
    this.renderStatsOnly();

    try {
      const res = await api.submitReview(word.id, this.dayNumber, status);
      if (res && res.stats) {
        this.stats = res.stats;
        this.renderStatsOnly();
      }
      this.showToast(status === 'G' ? `"${word.title}" marked known` : status === 'R' ? `"${word.title}" marked to review` : `"${word.title}" reset to W`);
    } catch (err) {
      console.error('Failed to sync rating:', err);
      word.status = previousStatus;
      this.updateWordStatusVisual(word);
      this.recalculateStats();
      this.renderStatsOnly();
      this.showToast('Sync error saving rating');
    }

    // Auto advance down if enabled
    if (this.settings.autoAdvance && status !== 'NONE' && status !== 'W') {
      const words = this.getActiveGroupWords();
      if (this.activeWordIndex < words.length - 1) {
        this.activeWordIndex++;
        this.updateGridSelectionVisual();
        if (this.modalWord) {
          this.modalWord = this.getActiveWord();
          this.renderModalsOnly();
        }
        this.ensureSelectionVisible();
      } else if (this.activeGroupIndex < this.groups.length - 1) {
        // Move to top of next group
        this.activeGroupIndex++;
        this.activeWordIndex = 0;
        this.updateGridSelectionVisual();
        if (this.modalWord) {
          this.modalWord = this.getActiveWord();
          this.renderModalsOnly();
        }
        this.ensureSelectionVisible();
      }
    }
  }

  recalculateStats() {
    let known = 0;
    let toReview = 0;
    let total = this.dayNumber * 30;

    for (const g of this.groups) {
      for (const w of g.words) {
        if (w.status === 'G') known++;
        else if (w.status === 'R') toReview++;
      }
    }

    const graded = known + toReview;
    const left = Math.max(0, total - graded);
    const gradedPercentage = total > 0 ? Math.round((graded / total) * 100) : 0;

    this.stats = {
      dayNumber: this.dayNumber,
      totalWords: total,
      known,
      toReview,
      left,
      graded,
      gradedPercentage
    };
  }

  toggleDefinition() {
    if (this.modalWord) {
      this.closeAllModals();
    } else {
      this.modalWord = this.getActiveWord();
      this.renderModalsOnly();
    }
  }

  speakActiveWord() {
    const word = this.modalWord || this.getActiveWord();
    if (!word) return;

    if (!word.pronunciationUrl) {
      this.showToast(`No audio pronunciation available for "${word.title}"`);
      return;
    }

    this.audioPlaying = true;
    this.updateAudioButtonsVisual(true);

    audioEngine.play(word.pronunciationUrl, (state) => {
      if (state === 'ended' || state === 'error' || state === 'unavailable') {
        this.audioPlaying = false;
        this.updateAudioButtonsVisual(false);
        if (state === 'error') {
          this.showToast(`Unable to play audio for "${word.title}"`);
        }
      }
    });
  }

  async toggleBookmarkActiveWord() {
    const word = this.modalWord || this.getActiveWord();
    if (!word) return;

    word.bookmarked = !word.bookmarked;
    this.updateWordBookmarkVisual(word);

    try {
      await api.toggleBookmark(word.id, this.dayNumber, word.bookmarked);
      this.showToast(word.bookmarked ? `Bookmarked "${word.title}"` : `Removed bookmark from "${word.title}"`);
    } catch (err) {
      console.error('Failed to sync bookmark:', err);
    }
  }

  escapeHtml(str) {
    if (!str) return '';
    return str
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
  }

  async saveCurrentWordNotes() {
    const word = this.modalWord || this.getActiveWord();
    if (!word) return;

    const textarea = document.getElementById('wordNotesTextarea');
    if (!textarea) return;

    const newNotes = textarea.value.trim();
    if (word.notes === newNotes) return;

    word.notes = newNotes;

    const statusEl = document.getElementById('notesSaveStatus');
    if (statusEl) {
      statusEl.textContent = 'Saving...';
      statusEl.style.color = '#2563EB';
    }

    try {
      await api.saveWordNotes(word.id, newNotes);
      if (statusEl) {
        statusEl.textContent = 'Saved ✓';
        statusEl.style.color = '#059669';
        setTimeout(() => {
          if (statusEl) statusEl.textContent = '';
        }, 2000);
      }
      this.showToast(`Saved notes for "${word.title}"`);
      const pill = document.querySelector(`.word-pill[data-word-id="${word.id}"]`);
      if (pill) {
        const badgesBlock = pill.querySelector('.word-badges-block');
        if (badgesBlock) {
          let noteIcon = badgesBlock.querySelector('.note-indicator-icon');
          if (newNotes) {
            if (!noteIcon) {
              const span = document.createElement('span');
              span.className = 'note-indicator-icon';
              span.title = 'Has notes';
              span.textContent = '📝';
              badgesBlock.prepend(span);
            }
          } else if (noteIcon) {
            noteIcon.remove();
          }
        }
      }
    } catch (err) {
      console.error('Failed to save notes:', err);
      if (statusEl) {
        statusEl.textContent = 'Failed to save';
        statusEl.style.color = '#DC2626';
      }
      this.showToast('Failed to save notes');
    }
  }

  async resetDayRatings() {
    if (!confirm(`Are you sure you want to reset all rated words for Day ${this.dayNumber}?`)) {
      return;
    }

    try {
      await api.resetDay(this.dayNumber);
      for (const g of this.groups) {
        for (const w of g.words) {
          w.status = 'W';
        }
      }
      this.recalculateStats();
      this.render();
      this.showToast(`Day ${this.dayNumber} words reset to W`);
    } catch (err) {
      console.error('Failed to reset day:', err);
      this.showToast('Error resetting day');
    }
  }

  async resetAllColors() {
    if (!confirm('Are you sure you want to reset everything? This will permanently erase all data about colors and progress across all groups and days, as if approaching for the first time.')) {
      return;
    }

    try {
      await api.resetAll();
      for (const g of this.groups) {
        for (const w of g.words) {
          w.status = 'W';
          w.prevDayStatus = 'W';
          w.bookmarked = false;
          w.reviewCount = 0;
        }
      }
      this.recalculateStats();
      this.render();
      this.showToast('All data erased. Pristine fresh state restored.');
    } catch (err) {
      console.error('Failed to reset all data:', err);
      this.showToast('Error resetting all data');
    }
  }

  shuffleArray(arr) {
    const copy = [...arr];
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
  }

  shuffleGroup(groupNum) {
    const gData = this.groups.find(g => g.group.groupNumber === groupNum);
    if (!gData || !gData.words) return;

    const currentWord = this.getActiveWord();
    const shuffled = this.shuffleArray(gData.words);
    this.groupWordOrders[groupNum] = shuffled.map(w => w.id);

    // Keep active selection following the current word if this group was active
    if (this.groups[this.activeGroupIndex]?.group?.groupNumber === groupNum && currentWord) {
      const newWords = this.getActiveGroupWords(this.activeGroupIndex);
      const newIdx = newWords.findIndex(w => w.id === currentWord.id);
      if (newIdx !== -1) {
        this.activeWordIndex = newIdx;
      }
    }
    if (this.modalWord && currentWord) {
      this.modalWord = currentWord;
    }

    this.showToast(`Group ${groupNum} words shuffled 🔀`);
    this.render();
  }

  resetGroupOrder(groupNum) {
    const currentWord = this.getActiveWord();
    delete this.groupWordOrders[groupNum];

    if (this.groups[this.activeGroupIndex]?.group?.groupNumber === groupNum && currentWord) {
      const newWords = this.getActiveGroupWords(this.activeGroupIndex);
      const newIdx = newWords.findIndex(w => w.id === currentWord.id);
      if (newIdx !== -1) {
        this.activeWordIndex = newIdx;
      }
    }
    if (this.modalWord && currentWord) {
      this.modalWord = currentWord;
    }

    this.showToast(`Group ${groupNum} restored to default order`);
    this.render();
  }

  shuffleAllGroups() {
    const currentWord = this.getActiveWord();
    for (const gData of this.groups) {
      const groupNum = gData.group.groupNumber;
      const shuffled = this.shuffleArray(gData.words);
      this.groupWordOrders[groupNum] = shuffled.map(w => w.id);
    }
    this.settings.filterOrder = 'shuffle';

    if (currentWord) {
      const newWords = this.getActiveGroupWords(this.activeGroupIndex);
      const newIdx = newWords.findIndex(w => w.id === currentWord.id);
      if (newIdx !== -1) {
        this.activeWordIndex = newIdx;
      }
    }
    if (this.modalWord && currentWord) {
      this.modalWord = currentWord;
    }

    this.showToast('All active groups shuffled 🔀');
    this.render();
  }

  resetAllGroupOrders() {
    const currentWord = this.getActiveWord();
    this.groupWordOrders = {};
    this.settings.filterOrder = 'default';

    if (currentWord) {
      const newWords = this.getActiveGroupWords(this.activeGroupIndex);
      const newIdx = newWords.findIndex(w => w.id === currentWord.id);
      if (newIdx !== -1) {
        this.activeWordIndex = newIdx;
      }
    }
    if (this.modalWord && currentWord) {
      this.modalWord = currentWord;
    }

    this.showToast('All groups restored to default order');
    this.render();
  }

  closeAllModals() {
    this.modalWord = null;
    this.showOptionsModal = false;
    this.showHelpModal = false;
    this.renderModalsOnly();
  }

  showToast(message) {
    const toast = document.getElementById('toastNotice');
    if (!toast) return;
    toast.textContent = message;
    toast.classList.add('show');
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => {
      toast.classList.remove('show');
    }, 2400);
  }

  ensureSelectionVisible() {
    const el = document.querySelector('.word-pill.active-selection');
    const container = document.querySelector('.mountain-grid-scroll');
    if (!el || !container) return;

    const elRect = el.getBoundingClientRect();
    const containerRect = container.getBoundingClientRect();

    // Check horizontal visibility relative to container
    if (elRect.left < containerRect.left) {
      container.scrollLeft -= (containerRect.left - elRect.left + 40);
    } else if (elRect.right > containerRect.right) {
      container.scrollLeft += (elRect.right - containerRect.right + 40);
    }
  }

  // Filter and sort helper
  filterWords(words, groupNum) {
    let result = [...words];

    // 1. Group-specific or global shuffle ordering
    if (groupNum && this.groupWordOrders[groupNum]) {
      const idOrder = this.groupWordOrders[groupNum];
      const idMap = new Map(idOrder.map((id, idx) => [id, idx]));
      result.sort((a, b) => {
        const idxA = idMap.has(a.id) ? idMap.get(a.id) : 999999;
        const idxB = idMap.has(b.id) ? idMap.get(b.id) : 999999;
        return idxA - idxB;
      });
    } else if (this.settings.filterOrder === 'shuffle') {
      if (groupNum && !this.groupWordOrders[groupNum]) {
        const shuffled = this.shuffleArray(result);
        this.groupWordOrders[groupNum] = shuffled.map(w => w.id);
        result = shuffled;
      } else {
        result.sort((a, b) => a.orderIndex - b.orderIndex);
      }
    } else if (this.settings.filterOrder === 'alpha') {
      result.sort((a, b) => a.title.localeCompare(b.title));
    } else if (this.settings.filterOrder === 'alpha-desc') {
      result.sort((a, b) => b.title.localeCompare(a.title));
    } else {
      // Default order
      result.sort((a, b) => a.orderIndex - b.orderIndex);
    }

    // 2. Filter by status / bookmarks
    if (this.settings.filterShow === 'ungraded') {
      result = result.filter(w => w.status === 'W' || w.status === 'NONE');
    } else if (this.settings.filterShow === 'green') {
      result = result.filter(w => w.status === 'G');
    } else if (this.settings.filterShow === 'red') {
      result = result.filter(w => w.status === 'R');
    } else if (this.settings.filterShow === 'bookmarked') {
      result = result.filter(w => w.bookmarked);
    }

    return result;
  }

  render() {
    const root = document.getElementById('app');
    if (!root) return;

    // Capture and preserve scroll positions
    const gridEl = document.querySelector('.mountain-grid-scroll');
    const prevScrollLeft = gridEl ? gridEl.scrollLeft : (this.savedScrollLeft || 0);
    const prevScrollTop = gridEl ? gridEl.scrollTop : (this.savedScrollTop || 0);
    const prevWinX = window.scrollX;
    const prevWinY = window.scrollY;

    root.innerHTML = `
      <!-- App Header -->
      <header class="app-header">
        <div class="brand-section">
          <div class="brand-logo">
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
              <path d="m8 3 4 8 5-5 5 15H2L8 3z"></path>
            </svg>
            Vocab Mountain
          </div>
        </div>
        <div class="header-links">
          <button class="header-link-btn" id="btnHelpGuide">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"></circle><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3"></path><line x1="12" y1="17" x2="12.01" y2="17"></line></svg>
            How to Use Vocab Mountain
          </button>
          <a class="header-link-btn" href="https://www.gregmat.com" target="_blank" rel="noreferrer">
            Vocab Check
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"></path><polyline points="15 3 21 3 21 9"></polyline><line x1="10" y1="14" x2="21" y2="3"></line></svg>
          </a>
          <a class="header-link-btn" href="https://www.gregmat.com" target="_blank" rel="noreferrer">
            Pairing
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"></path><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"></path></svg>
          </a>
          <button class="btn-options" id="btnOpenOptions">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z"></path><circle cx="12" cy="12" r="3"></circle></svg>
            Options
          </button>
        </div>
      </header>

      <main class="main-wrapper">
        <!-- Action Deck & Controls Panel -->
        <section class="deck-panel">
          <!-- Row 1: Physical Keypad & Action Keycaps -->
          <div class="deck-row">
            <div class="keypad-container">
              <!-- Navigation Pad -->
              <div class="nav-pad-wrapper">
                <div class="nav-arrows-grid">
                  <button class="nav-btn nav-up" id="btnNavUp" title="Up Arrow / k">^</button>
                  <button class="nav-btn nav-left" id="btnNavLeft" title="Left Arrow / h">&lt;</button>
                  <button class="nav-btn nav-down" id="btnNavDown" title="Down Arrow / j">v</button>
                  <button class="nav-btn nav-right" id="btnNavRight" title="Right Arrow / l">&gt;</button>
                </div>
                <span class="pad-label">Navigation</span>
              </div>

              <!-- Shortcut Keys -->
              <div class="action-keys-wrapper">
                <!-- D Definition -->
                <div class="keycap-item">
                  <button class="keycap-btn btn-key-def" id="btnActionDef" title="Press 'D'">D</button>
                  <span class="keycap-caption">Definition</span>
                </div>

                <!-- G I Knew This -->
                <div class="keycap-item">
                  <button class="keycap-btn btn-key-green" id="btnActionGreen" title="Press 'G'">G</button>
                  <span class="keycap-caption">I knew this</span>
                </div>

                <!-- R I Forgot This -->
                <div class="keycap-item">
                  <button class="keycap-btn btn-key-red" id="btnActionRed" title="Press 'R'">R</button>
                  <span class="keycap-caption">I forgot this</span>
                </div>

                <!-- W Reset -->
                <div class="keycap-item">
                  <button class="keycap-btn btn-key-reset" id="btnActionReset" title="Press 'W'">W</button>
                  <span class="keycap-caption">Reset</span>
                </div>

                <!-- S Speak -->
                <div class="keycap-item">
                  <button class="keycap-btn btn-key-speak" id="btnActionSpeak" title="Press 'S'">${this.audioPlaying ? '🔊' : 'S'}</button>
                  <span class="keycap-caption">Speak</span>
                </div>

                <!-- B Bookmark -->
                <div class="keycap-item">
                  <button class="keycap-btn btn-key-bookmark" id="btnActionBookmark" title="Press 'B'">B</button>
                  <span class="keycap-caption">Bookmark</span>
                </div>
              </div>
            </div>
          </div>

          <!-- Row 2: Filter Toolbar & Toggles -->
          <div class="filter-toolbar">
            <div class="toolbar-group">
              <!-- Show Filter -->
              <select class="select-dropdown" id="selectShowFilter">
                <option value="all" ${this.settings.filterShow === 'all' ? 'selected' : ''}>Show All</option>
                <option value="ungraded" ${this.settings.filterShow === 'ungraded' ? 'selected' : ''}>Show Ungraded</option>
                <option value="red" ${this.settings.filterShow === 'red' ? 'selected' : ''}>Show To Review (Red)</option>
                <option value="green" ${this.settings.filterShow === 'green' ? 'selected' : ''}>Show Known (Green)</option>
                <option value="bookmarked" ${this.settings.filterShow === 'bookmarked' ? 'selected' : ''}>Show Bookmarked</option>
              </select>

              <!-- Order Filter -->
              <select class="select-dropdown" id="selectOrderFilter">
                <option value="default" ${this.settings.filterOrder === 'default' ? 'selected' : ''}>Default Order</option>
                <option value="alpha" ${this.settings.filterOrder === 'alpha' ? 'selected' : ''}>Alphabetical (A-Z)</option>
                <option value="alpha-desc" ${this.settings.filterOrder === 'alpha-desc' ? 'selected' : ''}>Alphabetical (Z-A)</option>
                <option value="shuffle" ${this.settings.filterOrder === 'shuffle' ? 'selected' : ''}>Shuffled (Random)</option>
              </select>

              <button class="btn-toolbar-action" id="btnShuffleAll" title="Shuffle words in all active groups">
                🔀 Shuffle All
              </button>
            </div>

            <div class="toolbar-group">
              <!-- Toggles -->
              <label class="toggle-item">
                <div class="toggle-switch">
                  <input type="checkbox" id="toggleCloseDefOnNav" ${this.settings.closeDefOnNav ? 'checked' : ''}>
                  <span class="slider-round"></span>
                </div>
                Close Definition on Navigation
              </label>

              <label class="toggle-item">
                <div class="toggle-switch">
                  <input type="checkbox" id="toggleCenterDef" ${this.settings.centerDef ? 'checked' : ''}>
                  <span class="slider-round"></span>
                </div>
                Center Definition
              </label>

              <label class="toggle-item">
                <div class="toggle-switch">
                  <input type="checkbox" id="toggleShowPrevColor" ${this.settings.showPrevColor ? 'checked' : ''}>
                  <span class="slider-round"></span>
                </div>
                Show Previous Day Color
              </label>

              <button class="btn-reset-toolbar" id="btnResetDayToolbar" title="Reset ratings for Day ${this.dayNumber}">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"></path><path d="M3 3v5h5"></path></svg>
                Reset Day
              </button>

              <button class="btn-reset-toolbar btn-reset-all" id="btnResetAllToolbar" title="Reset all words and colors across all groups">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"></circle><line x1="15" y1="9" x2="9" y2="15"></line><line x1="9" y1="9" x2="15" y2="15"></line></svg>
                Reset Everything
              </button>
            </div>
          </div>

          <!-- Row 3: Day Slider & Cumulative Progress Bar -->
          <div class="progress-section">
            <div class="day-stepper-row">
              <button class="day-step-btn" id="btnPrevDay">&lt;</button>
              <div class="day-indicator">
                Day
                <select class="day-select-badge" id="selectDayBadge">
                  ${Array.from({ length: 34 }, (_, i) => i + 1).map(d => `
                    <option value="${d}" ${d === this.dayNumber ? 'selected' : ''}>${d}</option>
                  `).join('')}
                </select>
                of 34
              </div>
              <button class="day-step-btn" id="btnNextDay">&gt;</button>
            </div>

            <!-- Day Slider -->
            <div class="day-slider-container">
              <input type="range" class="day-slider" id="dayRangeSlider" min="1" max="34" value="${this.dayNumber}">
            </div>

            <!-- Metrics & Split Bar -->
            <div class="metrics-row" id="metricsRowContainer">
              ${this.renderMetricsHtml()}
            </div>
          </div>
        </section>

        <!-- Mode Tabs -->
        <div class="view-tabs-row">
          <button class="tab-btn ${this.activeTab === 'mountain' ? 'active' : ''}" id="tabMountain">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="m8 3 4 8 5-5 5 15H2L8 3z"></path></svg>
            Mountain
          </button>
          <button class="tab-btn ${this.activeTab === 'flashcards' ? 'active' : ''}" id="tabFlashcards">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="2" y="4" width="20" height="16" rx="2"></rect><path d="M7 15h0"></path><path d="M2 9.5h20"></path></svg>
            Flashcards
            <span class="badge-new">New</span>
          </button>
        </div>

        <!-- Tab Content -->
        ${this.activeTab === 'mountain' ? this.renderMountainGridHtml() : this.renderFlashcardsHtml()}
      </main>

      <!-- Modals Host Container -->
      <div id="modalsContainer">
        ${this.renderModalsHtml()}
      </div>

      <!-- Toast Notification -->
      <div class="toast-notice" id="toastNotice"></div>
    `;

    this.attachDomListeners();
    this.attachModalListeners();

    // Restore horizontal and vertical scroll positions
    const newGridEl = document.querySelector('.mountain-grid-scroll');
    if (newGridEl) {
      newGridEl.scrollLeft = prevScrollLeft;
      newGridEl.scrollTop = prevScrollTop;
      newGridEl.addEventListener('scroll', (e) => {
        this.savedScrollLeft = e.target.scrollLeft;
        this.savedScrollTop = e.target.scrollTop;
      }, { passive: true });
    }
    window.scrollTo(prevWinX, prevWinY);
  }

  renderModalsHtml() {
    return `
      ${this.modalWord ? this.renderDefinitionModalHtml() : ''}
      ${this.showOptionsModal ? this.renderOptionsModalHtml() : ''}
      ${this.showHelpModal ? this.renderHelpModalHtml() : ''}
    `;
  }

  renderModalsOnly() {
    const container = document.getElementById('modalsContainer');
    if (!container) {
      this.render();
      return;
    }
    container.innerHTML = this.renderModalsHtml();
    this.attachModalListeners();
  }

  renderMetricsHtml() {
    const greenWidth = this.stats.totalWords > 0 ? (this.stats.known / this.stats.totalWords) * 100 : 0;
    const redWidth = this.stats.totalWords > 0 ? (this.stats.toReview / this.stats.totalWords) * 100 : 0;

    return `
      <div class="metric-pills-group">
        <span class="metric-pill">
          <span class="dot-indicator dot-green"></span>
          <strong>${this.stats.known}</strong> known
        </span>
        <span class="metric-pill">
          <span class="dot-indicator dot-red"></span>
          <strong>${this.stats.toReview}</strong> to review
        </span>
        <span class="metric-pill">
          <span class="dot-indicator dot-grey"></span>
          <strong>${this.stats.left}</strong> left
        </span>
      </div>

      <div class="dual-progress-bar-wrapper">
        <div class="prog-segment-green" style="width: ${greenWidth}%"></div>
        <div class="prog-segment-red" style="width: ${redWidth}%"></div>
      </div>

      <div class="graded-tally-text">
        ${this.stats.graded}/${this.stats.totalWords} graded
      </div>
    `;
  }

  renderStatsOnly() {
    const container = document.getElementById('metricsRowContainer');
    if (container) {
      container.innerHTML = this.renderMetricsHtml();
    }
  }

  renderMountainGridHtml() {
    return `
      <div class="mountain-grid-scroll">
        <div class="mountain-columns-container">
          ${this.groups.map((gData, gIdx) => {
            const filteredWords = this.filterWords(gData.words, gData.group.groupNumber);
            const isGroupShuffled = Boolean(this.groupWordOrders[gData.group.groupNumber]);
            return `
              <div class="group-column" data-group-index="${gIdx}">
                <div class="group-header">
                  <div class="group-title-row">
                    <div class="group-title">${gData.group.title}</div>
                    <button class="btn-group-shuffle ${isGroupShuffled ? 'is-shuffled' : ''}" 
                            data-group-num="${gData.group.groupNumber}" 
                            title="Shuffle words in ${gData.group.title}">
                      ${isGroupShuffled ? '🔀 Shuffled' : '🔀 Shuffle'}
                    </button>
                  </div>
                  <a class="group-test-link" href="${gData.group.testUrl || '#'}" target="_blank" rel="noreferrer">
                    Take Test ${gData.group.groupNumber}
                    <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"></path><polyline points="15 3 21 3 21 9"></polyline><line x1="10" y1="14" x2="21" y2="3"></line></svg>
                  </a>
                </div>
                <div class="words-list">
                  ${filteredWords.map((word, wIdx) => {
                    const isSelected = (gIdx === this.activeGroupIndex && wIdx === this.activeWordIndex);
                    
                    // Determine status to show (incorporating previous day if unrated)
                    let statusClass = `status-${word.status}`;
                    const isUnset = word.status === 'W' || word.status === 'NONE';
                    if (isUnset && this.settings.showPrevColor && word.prevDayStatus && word.prevDayStatus !== 'W' && word.prevDayStatus !== 'NONE') {
                      statusClass = `status-${word.prevDayStatus} prev-day-tint`;
                    }

                    const defCount = word.definitionCount !== undefined 
                      ? word.definitionCount 
                      : (word.descriptionHtml ? (word.descriptionHtml.match(/<hr/gi) || []).length + 1 : 1);

                    return `
                      <div class="word-pill ${statusClass} ${isSelected ? 'active-selection' : ''}" 
                           data-group-idx="${gIdx}" 
                           data-word-idx="${wIdx}"
                           data-word-id="${word.id}">
                        <div class="word-left-block">
                          <span class="word-status-dot"></span>
                          <span class="word-title-text">${word.title}</span>
                          ${defCount > 1 ? `<span class="word-count-badge">(${defCount})</span>` : ''}
                        </div>
                        <div class="word-badges-block">
                          ${word.notes ? `<span class="note-indicator-icon" title="Has personal notes">📝</span>` : ''}
                          ${word.bookmarked ? `<span class="bookmark-icon">★</span>` : ''}
                        </div>
                      </div>
                    `;
                  }).join('')}
                </div>
              </div>
            `;
          }).join('')}
        </div>
      </div>
    `;
  }

  renderFlashcardsHtml() {
    const allWords = this.groups.flatMap((g, gIdx) => this.getActiveGroupWords(gIdx));
    if (allWords.length === 0) return `<div class="flashcards-container">No words available for Day ${this.dayNumber}</div>`;

    if (this.flashcardIndex >= allWords.length) this.flashcardIndex = 0;
    const word = allWords[this.flashcardIndex];

    return `
      <div class="flashcards-container">
        <div class="flashcard" id="activeFlashcard">
          <div class="modal-group-badge">Group ${word.groupNumber} • Card ${this.flashcardIndex + 1} of ${allWords.length}</div>
          
          <div class="flashcard-word">
            ${this.flashcardFlipped ? word.descriptionHtml : word.title}
          </div>

          <div class="flashcard-hint">
            ${this.flashcardFlipped ? 'Click card to show word' : 'Click card to reveal definition • Press G / R / W to rate'}
          </div>
        </div>

        <div style="display: flex; gap: 12px; margin-top: 24px;">
          <button class="rating-btn-footer btn-modal-green" id="btnCardGreen">G: I knew this</button>
          <button class="rating-btn-footer btn-modal-red" id="btnCardRed">R: I forgot this</button>
          <button class="rating-btn-footer btn-modal-reset" id="btnCardReset">W: Reset</button>
          <button class="icon-action-btn" id="btnNextCard">Next Word →</button>
        </div>
      </div>
    `;
  }

  renderDefinitionModalHtml() {
    const word = this.modalWord;
    if (!word) return '';

    return `
      <div class="modal-overlay" id="definitionModalOverlay">
        <div class="modal-content" onclick="event.stopPropagation()">
          <div class="modal-header">
            <div class="modal-title-row">
              <span class="modal-word-title">${word.title}</span>
              ${(word.definitionCount || 1) > 1 ? `<span class="modal-group-badge" style="background:#F1F5F9; color:#475467;">${word.definitionCount} definitions</span>` : ''}
              <span class="modal-group-badge">Group ${word.groupNumber}</span>
            </div>
            <div class="modal-header-actions">
              <button class="icon-action-btn ${this.audioPlaying ? 'active' : ''}" id="btnModalSpeak" title="Pronounce word (S)">
                ${this.audioPlaying ? '🔊 Playing...' : '🔊 Speak (S)'}
              </button>
              <button class="icon-action-btn ${word.bookmarked ? 'active' : ''}" id="btnModalBookmark" title="Bookmark word (B)">
                ${word.bookmarked ? '★ Bookmarked' : '☆ Bookmark (B)'}
              </button>
              <button class="modal-close-btn" id="btnModalClose" title="Close (Esc)">✕</button>
            </div>
          </div>

          <div class="modal-body">
            ${word.descriptionHtml}

            <!-- Personal Notes Section -->
            <div class="modal-notes-section">
              <div class="modal-notes-header">
                <span class="notes-title">
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"></path></svg>
                  Personal Notes & Etymology
                </span>
                <span class="notes-save-status" id="notesSaveStatus"></span>
              </div>
              
              <div class="notes-editor-wrapper">
                <textarea 
                  class="notes-textarea" 
                  id="wordNotesTextarea" 
                  placeholder="Add your memory hooks, etymology, links to other words, or personal notes..."
                  rows="3"
                >${this.escapeHtml(word.notes || '')}</textarea>
                
                <div class="notes-actions-row">
                  <span class="notes-hint">Auto-saves on blur or click Save Note</span>
                  <button class="btn-save-note" id="btnSaveWordNote">
                    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"></path><polyline points="17 21 17 13 7 13 7 21"></polyline><polyline points="7 3 7 8 15 8"></polyline></svg>
                    Save Note
                  </button>
                </div>
              </div>
            </div>
          </div>

          <div class="modal-footer">
            <div class="modal-footer-ratings">
              <button class="rating-btn-footer btn-modal-green" id="btnModalGreen">
                <strong>G</strong> I knew this
              </button>
              <button class="rating-btn-footer btn-modal-red" id="btnModalRed">
                <strong>R</strong> I forgot this
              </button>
              <button class="rating-btn-footer btn-modal-reset" id="btnModalReset">
                <strong>W</strong> Reset
              </button>
            </div>

            <div class="modal-nav-arrows">
              <button class="icon-action-btn" id="btnModalPrevWord" title="Previous word">← Prev</button>
              <button class="icon-action-btn" id="btnModalNextWord" title="Next word">Next →</button>
            </div>
          </div>
        </div>
      </div>
    `;
  }

  renderOptionsModalHtml() {
    return `
      <div class="modal-overlay" id="optionsModalOverlay">
        <div class="modal-content" onclick="event.stopPropagation()">
          <div class="modal-header">
            <span class="modal-word-title" style="font-size: 19px;">Vocab Mountain Options</span>
            <button class="modal-close-btn" id="btnCloseOptions">✕</button>
          </div>
          <div class="modal-body">
            <p><strong>Preferences & Automation</strong></p>
            <div style="display: flex; flex-direction: column; gap: 14px; margin-top: 14px;">
              <label class="toggle-item">
                <div class="toggle-switch">
                  <input type="checkbox" id="optAutoAdvance" ${this.settings.autoAdvance ? 'checked' : ''}>
                  <span class="slider-round"></span>
                </div>
                Auto-advance cursor down after pressing G or R
              </label>

              <label class="toggle-item">
                <div class="toggle-switch">
                  <input type="checkbox" id="optCloseDefOnNav" ${this.settings.closeDefOnNav ? 'checked' : ''}>
                  <span class="slider-round"></span>
                </div>
                Close Definition modal automatically when pressing Arrow keys
              </label>

              <label class="toggle-item">
                <div class="toggle-switch">
                  <input type="checkbox" id="optCenterDef" ${this.settings.centerDef ? 'checked' : ''}>
                  <span class="slider-round"></span>
                </div>
                Center definition dialog in viewport
              </label>

              <label class="toggle-item">
                <div class="toggle-switch">
                  <input type="checkbox" id="optShowPrevColor" ${this.settings.showPrevColor ? 'checked' : ''}>
                  <span class="slider-round"></span>
                </div>
                Show previous day's rating color for words not yet tested today
              </label>
            </div>

            <hr>
            <p><strong>Database & Progress Tracking</strong></p>
            <p style="font-size: 13.5px; color: #64748B;">
              Your ratings are stored in the persistent database. You can review your historical retention across all 34 groups at any time.
            </p>

            <hr>
            <p><strong>Backup & Device Transfer</strong></p>
            <p style="font-size: 13px; color: #64748B; margin-bottom: 10px;">
              Export your review progress, custom notes, and settings to a JSON file to transfer between laptops or keep a safe backup.
            </p>
            <div style="display: flex; gap: 10px; flex-wrap: wrap; align-items: center;">
              <a href="${api.getExportBackupUrl()}" download="vocab_mountain_backup.json" class="btn-reset-toolbar" id="btnExportBackup" style="text-decoration: none; display: inline-flex; align-items: center; gap: 6px; color: inherit;">
                📥 Export Backup (JSON)
              </a>
              <label class="btn-reset-toolbar" style="cursor: pointer; display: inline-flex; align-items: center; gap: 6px;">
                📤 Import Backup (JSON)
                <input type="file" id="inputImportBackup" accept=".json" style="display: none;">
              </label>
            </div>

            <hr>
            <p><strong>Reset Word Colors & Ratings</strong></p>
            <p style="font-size: 13px; color: #64748B; margin-bottom: 10px;">
              Reset ratings for the current day or clear all word ratings across the entire vocabulary mountain.
            </p>
            <div style="display: flex; gap: 10px; flex-wrap: wrap;">
              <button class="btn-reset-toolbar" id="btnOptResetDay">Reset Day ${this.dayNumber}</button>
              <button class="btn-reset-toolbar btn-reset-all" id="btnOptResetAll">Reset Everything (All 34 Groups)</button>
            </div>
          </div>
          <div class="modal-footer">
            <div></div>
            <button class="btn-options" id="btnSaveOptions">Save & Close</button>
          </div>
        </div>
      </div>
    `;
  }

  renderHelpModalHtml() {
    return `
      <div class="modal-overlay" id="helpModalOverlay">
        <div class="modal-content" onclick="event.stopPropagation()">
          <div class="modal-header">
            <span class="modal-word-title" style="font-size: 19px;">How to Use Vocab Mountain</span>
            <button class="modal-close-btn" id="btnCloseHelp">✕</button>
          </div>
          <div class="modal-body">
            <p><strong>The GregMat Vocab Mountain Method:</strong></p>
            <ul>
              <li><strong>Cumulative Daily Spaced Repetition</strong>: Each day tests all groups from Group 1 up to Day <em>N</em>. On Day 8, you test Groups 1 to 8 (240 words).</li>
              <li><strong>Zero Friction Keyboard Testing</strong>: Keep your hands on the keyboard for ultra-fast recall practice!</li>
            </ul>

            <hr>
            <p><strong>Keyboard Shortcuts:</strong></p>
            <table style="width: 100%; border-collapse: collapse; font-size: 13.5px; margin-top: 8px;">
              <tr style="border-bottom: 1px solid #E2E8F0;"><td style="padding: 6px 0;"><strong>G</strong></td><td>Mark as Known (Green)</td></tr>
              <tr style="border-bottom: 1px solid #E2E8F0;"><td style="padding: 6px 0;"><strong>R</strong></td><td>Mark as Forgot / To Review (Red)</td></tr>
              <tr style="border-bottom: 1px solid #E2E8F0;"><td style="padding: 6px 0;"><strong>W</strong></td><td>Reset word color (Clear rating)</td></tr>
              <tr style="border-bottom: 1px solid #E2E8F0;"><td style="padding: 6px 0;"><strong>D</strong></td><td>Toggle definition & synonyms popup</td></tr>
              <tr style="border-bottom: 1px solid #E2E8F0;"><td style="padding: 6px 0;"><strong>S</strong></td><td>Play pronunciation audio</td></tr>
              <tr style="border-bottom: 1px solid #E2E8F0;"><td style="padding: 6px 0;"><strong>B</strong></td><td>Toggle bookmark star</td></tr>
              <tr><td style="padding: 6px 0;"><strong>Arrows</strong></td><td>Navigate grid columns and words</td></tr>
            </table>
          </div>
          <div class="modal-footer">
            <div></div>
            <button class="btn-options" id="btnCloseHelpBtn">Got it!</button>
          </div>
        </div>
      </div>
    `;
  }

  attachDomListeners() {
    // Navigation pad
    document.getElementById('btnNavUp')?.addEventListener('click', () => this.handleNavigate('up'));
    document.getElementById('btnNavDown')?.addEventListener('click', () => this.handleNavigate('down'));
    document.getElementById('btnNavLeft')?.addEventListener('click', () => this.handleNavigate('left'));
    document.getElementById('btnNavRight')?.addEventListener('click', () => this.handleNavigate('right'));

    // Action Keycaps
    document.getElementById('btnActionDef')?.addEventListener('click', () => this.toggleDefinition());
    document.getElementById('btnActionGreen')?.addEventListener('click', () => this.rateActiveWord('G'));
    document.getElementById('btnActionRed')?.addEventListener('click', () => this.rateActiveWord('R'));
    document.getElementById('btnActionReset')?.addEventListener('click', () => this.rateActiveWord('W'));
    document.getElementById('btnActionSpeak')?.addEventListener('click', () => this.speakActiveWord());
    document.getElementById('btnActionBookmark')?.addEventListener('click', () => this.toggleBookmarkActiveWord());

    // Filter selects
    document.getElementById('selectShowFilter')?.addEventListener('change', (e) => {
      this.settings.filterShow = e.target.value;
      this.render();
    });

    document.getElementById('selectOrderFilter')?.addEventListener('change', (e) => {
      this.settings.filterOrder = e.target.value;
      if (this.settings.filterOrder === 'shuffle') {
        this.shuffleAllGroups();
      } else if (this.settings.filterOrder === 'default') {
        this.resetAllGroupOrders();
      } else {
        this.render();
      }
    });

    // Toggles
    document.getElementById('toggleCloseDefOnNav')?.addEventListener('change', (e) => {
      this.settings.closeDefOnNav = e.target.checked;
      api.updateSettings({ closeDefOnNav: this.settings.closeDefOnNav });
    });

    document.getElementById('toggleCenterDef')?.addEventListener('change', (e) => {
      this.settings.centerDef = e.target.checked;
      api.updateSettings({ centerDef: this.settings.centerDef });
    });

    document.getElementById('toggleShowPrevColor')?.addEventListener('change', (e) => {
      this.settings.showPrevColor = e.target.checked;
      api.updateSettings({ showPrevColor: this.settings.showPrevColor });
      this.render();
    });

    // Reset Day button
    document.getElementById('btnResetDayToolbar')?.addEventListener('click', () => this.resetDayRatings());

    // Reset Everything button (All groups & days)
    document.getElementById('btnResetAllToolbar')?.addEventListener('click', () => this.resetAllColors());

    // Shuffle All groups button
    document.getElementById('btnShuffleAll')?.addEventListener('click', () => this.shuffleAllGroups());

    // Per-group shuffle buttons
    document.querySelectorAll('.btn-group-shuffle').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const gNum = parseInt(btn.getAttribute('data-group-num'), 10);
        this.shuffleGroup(gNum);
      });
    });

    // Day stepper & slider
    document.getElementById('btnPrevDay')?.addEventListener('click', () => {
      if (this.dayNumber > 1) this.loadDay(this.dayNumber - 1);
    });
    document.getElementById('btnNextDay')?.addEventListener('click', () => {
      if (this.dayNumber < 34) this.loadDay(this.dayNumber + 1);
    });
    document.getElementById('selectDayBadge')?.addEventListener('change', (e) => {
      this.loadDay(parseInt(e.target.value, 10));
    });
    document.getElementById('dayRangeSlider')?.addEventListener('input', (e) => {
      this.loadDay(parseInt(e.target.value, 10));
    });

    // View tabs
    document.getElementById('tabMountain')?.addEventListener('click', () => {
      this.activeTab = 'mountain';
      this.render();
    });
    document.getElementById('tabFlashcards')?.addEventListener('click', () => {
      this.activeTab = 'flashcards';
      this.flashcardFlipped = false;
      this.render();
    });

    // Flashcard events
    document.getElementById('activeFlashcard')?.addEventListener('click', () => {
      this.flashcardFlipped = !this.flashcardFlipped;
      this.render();
    });
    document.getElementById('btnCardGreen')?.addEventListener('click', () => {
      this.rateActiveWord('G');
      this.flashcardIndex++;
      this.flashcardFlipped = false;
      this.render();
    });
    document.getElementById('btnCardRed')?.addEventListener('click', () => {
      this.rateActiveWord('R');
      this.flashcardIndex++;
      this.flashcardFlipped = false;
      this.render();
    });
    document.getElementById('btnCardReset')?.addEventListener('click', () => {
      this.rateActiveWord('W');
    });
    document.getElementById('btnNextCard')?.addEventListener('click', () => {
      this.flashcardIndex++;
      this.flashcardFlipped = false;
      this.render();
    });

    // Word pill click in grid
    document.querySelectorAll('.word-pill').forEach(pill => {
      pill.addEventListener('click', (e) => {
        const gIdx = parseInt(pill.getAttribute('data-group-idx'), 10);
        const wIdx = parseInt(pill.getAttribute('data-word-idx'), 10);
        const wordId = parseInt(pill.getAttribute('data-word-id'), 10);
        this.activeGroupIndex = gIdx;
        this.activeWordIndex = wIdx;

        const groupWords = this.getActiveGroupWords(gIdx);
        const matchedWord = wordId ? groupWords.find(w => w.id === wordId) : null;
        if (matchedWord) {
          const actualIdx = groupWords.indexOf(matchedWord);
          if (actualIdx !== -1) {
            this.activeWordIndex = actualIdx;
          }
          this.modalWord = matchedWord;
        } else {
          this.modalWord = groupWords[wIdx] || this.getActiveWord();
        }
        this.updateGridSelectionVisual();
        this.renderModalsOnly();
      });
    });

    // Options Modal opener
    document.getElementById('btnOpenOptions')?.addEventListener('click', () => {
      this.showOptionsModal = true;
      this.renderModalsOnly();
    });

    // Help Guide Modal opener
    document.getElementById('btnHelpGuide')?.addEventListener('click', () => {
      this.showHelpModal = true;
      this.renderModalsOnly();
    });
  }

  attachModalListeners() {
    // Definition Modal listeners
    document.getElementById('definitionModalOverlay')?.addEventListener('click', () => this.closeAllModals());
    document.getElementById('btnModalClose')?.addEventListener('click', () => this.closeAllModals());
    document.getElementById('btnModalSpeak')?.addEventListener('click', () => this.speakActiveWord());
    document.getElementById('btnModalBookmark')?.addEventListener('click', () => this.toggleBookmarkActiveWord());
    document.getElementById('btnSaveWordNote')?.addEventListener('click', () => this.saveCurrentWordNotes());
    document.getElementById('wordNotesTextarea')?.addEventListener('blur', () => this.saveCurrentWordNotes());
    document.getElementById('btnModalGreen')?.addEventListener('click', () => this.rateActiveWord('G'));
    document.getElementById('btnModalRed')?.addEventListener('click', () => this.rateActiveWord('R'));
    document.getElementById('btnModalReset')?.addEventListener('click', () => this.rateActiveWord('W'));
    document.getElementById('btnModalPrevWord')?.addEventListener('click', () => this.handleNavigate('up'));
    document.getElementById('btnModalNextWord')?.addEventListener('click', () => this.handleNavigate('down'));

    // Options Modal
    document.getElementById('inputImportBackup')?.addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;

      try {
        const text = await file.text();
        const json = JSON.parse(text);
        this.showToast('Importing backup...');
        const res = await api.importBackup(json);
        this.showToast(`Restored ${res.restoredNotesCount} notes and ${res.restoredReviewsCount} reviews!`);
        this.closeAllModals();
        await this.loadDay(this.dayNumber);
      } catch (err) {
        alert('Failed to import backup: ' + err.message);
      }
    });

    document.getElementById('btnOptResetDay')?.addEventListener('click', () => {
      this.resetDayRatings();
      this.closeAllModals();
    });
    document.getElementById('btnOptResetAll')?.addEventListener('click', () => {
      this.resetAllColors();
      this.closeAllModals();
    });
    document.getElementById('btnCloseOptions')?.addEventListener('click', () => this.closeAllModals());
    document.getElementById('optionsModalOverlay')?.addEventListener('click', () => this.closeAllModals());
    document.getElementById('btnSaveOptions')?.addEventListener('click', () => {
      const autoAdvance = document.getElementById('optAutoAdvance')?.checked;
      const closeDefOnNav = document.getElementById('optCloseDefOnNav')?.checked;
      const centerDef = document.getElementById('optCenterDef')?.checked;
      const showPrevColor = document.getElementById('optShowPrevColor')?.checked;

      this.settings = {
        ...this.settings,
        autoAdvance,
        closeDefOnNav,
        centerDef,
        showPrevColor
      };
      api.updateSettings(this.settings);
      this.closeAllModals();
      this.showToast('Options saved');
    });

    // Help Guide Modal
    document.getElementById('btnCloseHelp')?.addEventListener('click', () => this.closeAllModals());
    document.getElementById('btnCloseHelpBtn')?.addEventListener('click', () => this.closeAllModals());
    document.getElementById('helpModalOverlay')?.addEventListener('click', () => this.closeAllModals());
  }
}

// Bootstrap app on DOM loaded
window.addEventListener('DOMContentLoaded', () => {
  new VocabMountainApp();
});

