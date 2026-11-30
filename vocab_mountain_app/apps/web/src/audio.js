// Audio pronunciation player using HTML5 Audio

class AudioEngine {
  constructor() {
    this.currentAudio = null;
    this.cache = new Map();
  }

  play(url, onStateChange = () => {}) {
    if (!url) {
      console.warn('No pronunciation audio URL available for this word.');
      onStateChange('unavailable');
      return;
    }

    try {
      if (this.currentAudio) {
        this.currentAudio.pause();
        this.currentAudio.currentTime = 0;
      }

      onStateChange('loading');
      let audio = this.cache.get(url);
      if (!audio) {
        audio = new Audio(url);
        this.cache.set(url, audio);
      }

      this.currentAudio = audio;

      audio.onplay = () => onStateChange('playing');
      audio.onended = () => onStateChange('ended');
      audio.onerror = (err) => {
        console.warn('Audio playback error (possible network or CORS restriction):', err);
        onStateChange('error');
      };

      const playPromise = audio.play();
      if (playPromise !== undefined) {
        playPromise.catch((err) => {
          console.warn('Audio play request blocked or failed:', err);
          onStateChange('error');
        });
      }
    } catch (e) {
      console.warn('Audio playback exception:', e);
      onStateChange('error');
    }
  }

  stop() {
    if (this.currentAudio) {
      this.currentAudio.pause();
      this.currentAudio.currentTime = 0;
    }
  }
}

export const audioEngine = new AudioEngine();

