/**
 * Background music playlist controller for the Section-F yearbook.
 * Starts playback on the user's first tap of the opening crest logo or open button.
 */
export class BackgroundMusic {
  constructor({ tracks, volume = 0.45, onChange } = {}) {
    this.tracks = Array.isArray(tracks) && tracks.length
      ? tracks
      : ['audio/1.mp3', 'audio/2.mp3', 'audio/3.mp3'];
    this.index = 0;
    this.started = false;
    this.isPlaying = false;
    this._consecutiveErrors = 0;
    this.onChange = typeof onChange === 'function' ? onChange : () => {};

    this.audio = new Audio();
    this.audio.preload = 'auto';
    this.audio.volume = volume;
    this.audio.src = this.tracks[this.index];

    this.audio.addEventListener('play', () => {
      this.isPlaying = true;
      this._consecutiveErrors = 0;
      this.onChange(this.getState());
    });

    this.audio.addEventListener('pause', () => {
      this.isPlaying = false;
      this.onChange(this.getState());
    });

    this.audio.addEventListener('ended', () => {
      this.next();
    });

    this.audio.addEventListener('error', () => {
      this._consecutiveErrors += 1;
      if (this.started && this._consecutiveErrors < this.tracks.length) {
        this.next();
      } else {
        this.isPlaying = false;
        this.onChange(this.getState());
      }
    });
  }

  getState() {
    return {
      isPlaying: this.isPlaying,
      index: this.index,
      total: this.tracks.length,
      src: this.tracks[this.index],
    };
  }

  start() {
    if (this.started) {
      if (this.audio.paused) {
        this._playCurrent();
      }
      return;
    }
    this.started = true;
    this._playCurrent();
  }

  toggle() {
    if (!this.started) {
      this.start();
      return;
    }
    if (this.audio.paused) {
      this._playCurrent();
    } else {
      this.audio.pause();
    }
  }

  next() {
    this.index = (this.index + 1) % this.tracks.length;
    this.audio.src = this.tracks[this.index];
    this.audio.currentTime = 0;
    this.started = true;
    this._playCurrent();
  }

  _playCurrent() {
    this.onChange(this.getState());
    const playPromise = this.audio.play();
    if (playPromise && typeof playPromise.catch === 'function') {
      playPromise.catch(() => {
        this.isPlaying = false;
        this.onChange(this.getState());
      });
    }
  }

  destroy() {
    this.audio.pause();
    this.audio.removeAttribute('src');
    this.audio.load();
  }
}
