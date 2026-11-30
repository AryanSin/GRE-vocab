// Keyboard shortcut manager for Vocab Mountain

export function setupKeyboardNavigation({
  onNavigate,
  onRateKnown,
  onRateForgot,
  onResetRating,
  onToggleDefinition,
  onSpeak,
  onToggleBookmark,
  onCloseModal,
  isModalOpen
}) {
  window.addEventListener('keydown', (e) => {
    // Ignore keystrokes inside input / select / textarea
    const activeTag = document.activeElement ? document.activeElement.tagName.toLowerCase() : '';
    if (activeTag === 'input' || activeTag === 'textarea' || activeTag === 'select') {
      if (e.key === 'Escape') {
        document.activeElement.blur();
      }
      return;
    }

    const key = e.key.toLowerCase();

    // 1. Close modal with Escape
    if (e.key === 'Escape') {
      if (isModalOpen()) {
        e.preventDefault();
        onCloseModal();
        return;
      }
    }

    // 2. Definition toggle
    if (key === 'd') {
      e.preventDefault();
      onToggleDefinition();
      return;
    }

    // 3. Mark Known (Green)
    if (key === 'g') {
      e.preventDefault();
      onRateKnown();
      return;
    }

    // 4. Mark Forgot (Red)
    if (key === 'r') {
      e.preventDefault();
      onRateForgot();
      return;
    }

    // 5. Reset Rating
    if (key === 'w') {
      e.preventDefault();
      onResetRating();
      return;
    }

    // 6. Speak / Pronounce
    if (key === 's') {
      e.preventDefault();
      onSpeak();
      return;
    }

    // 7. Bookmark
    if (key === 'b') {
      e.preventDefault();
      onToggleBookmark();
      return;
    }

    // 8. Arrow Navigation
    if (e.key === 'ArrowUp' || key === 'k') {
      e.preventDefault();
      onNavigate('up');
      return;
    }
    if (e.key === 'ArrowDown' || key === 'j') {
      e.preventDefault();
      onNavigate('down');
      return;
    }
    if (e.key === 'ArrowLeft' || key === 'h') {
      e.preventDefault();
      onNavigate('left');
      return;
    }
    if (e.key === 'ArrowRight' || key === 'l') {
      e.preventDefault();
      onNavigate('right');
      return;
    }
  });
}

