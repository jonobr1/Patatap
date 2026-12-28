// Patatap Sequencer & Metronome
// Adds non-destructive recording, looping, and metronome on top of existing trigger system.

import animations from './animations/index.js';

class Sequencer {
  constructor() {
    this.bpm = 120;
    this.metronomeOn = false;
    this.tracks = Array.from({ length: 8 }, () => ({
      events: [], // [{ step: number, hash: string }]
      isRecording: false,
      isPlaying: false,
      length: 16 // steps (16th notes)
    }));
    this.currentTrack = 0;
    this.isPlaying = false;
    this.step = 0;
    this.intervalId = null;
    this.metroIntervalId = null;
    this.triggerFn = null; // will be set from index.js
    this.ctx = null;

    this.initUI();
  }

  setTrigger(fn) {
    this.triggerFn = fn;
  }

  setAudioContext(ctx) {
    this.ctx = ctx;
  }

  initUI() {
    // Create floating control panel
    const panel = document.createElement('div');
    panel.id = 'sequencer-panel';
    panel.innerHTML = `
      <div style="position:fixed; bottom:20px; right:20px; background:rgba(0,0,0,0.75); color:#fff; padding:16px; border-radius:12px; font-family:sans-serif; font-size:14px; z-index:1000; min-width:220px; backdrop-filter:blur(8px);">
        <div style="margin-bottom:8px; font-weight:bold;">Metronome & Looper</div>
        <div>
          <label>BPM: <input id="bpm" type="number" min="40" max="200" value="120" style="width:60px;"></label>
          <button id="metro-toggle">Metronome: Off</button>
        </div>
        <div style="margin:8px 0;">
          Track: <select id="track-select">
            ${Array.from({length:8}, (_,i) => `<option value="${i}">Track ${i+1}</option>`).join('')}
          </select>
          <button id="record-btn">Record</button>
          <button id="clear-track">Clear</button>
        </div>
        <div>
          <button id="play-btn">Play All</button>
          <button id="stop-btn">Stop</button>
          <button id="clear-all">Clear All</button>
        </div>
        <div id="status" style="margin-top:8px; font-size:12px; opacity:0.8;"></div>
      </div>
    `;
    document.body.appendChild(panel);

    // Wire up controls
    document.getElementById('bpm').addEventListener('change', (e) => {
      this.bpm = Math.max(40, Math.min(200, parseInt(e.target.value) || 120));
      this.restartIfPlaying();
    });

    document.getElementById('metro-toggle').addEventListener('click', () => {
      this.metronomeOn = !this.metronomeOn;
      document.getElementById('metro-toggle').textContent = `Metronome: ${this.metronomeOn ? 'On' : 'Off'}`;
      if (this.metronomeOn) this.startMetronome();
      else this.stopMetronome();
    });

    document.getElementById('track-select').addEventListener('change', (e) => {
      this.currentTrack = parseInt(e.target.value);
      this.updateStatus();
    });

    document.getElementById('record-btn').addEventListener('click', () => this.toggleRecord());
    document.getElementById('clear-track').addEventListener('click', () => this.clearTrack(this.currentTrack));
    document.getElementById('play-btn').addEventListener('click', () => this.play());
    document.getElementById('stop-btn').addEventListener('click', () => this.stop());
    document.getElementById('clear-all').addEventListener('click', () => this.clearAll());

    this.updateStatus();
  }

  updateStatus() {
    const track = this.tracks[this.currentTrack];
    const status = document.getElementById('status');
    if (status) {
      status.textContent = `Track ${this.currentTrack + 1}: ${track.events.length} events | Recording: ${track.isRecording} | Playing: ${this.isPlaying}`;
    }
  }

  getStepDuration() {
    // 16th note duration in ms
    return (60000 / this.bpm) / 4;
  }

  startMetronome() {
    this.stopMetronome();
    const click = () => {
      if (!this.ctx) return;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.frequency.value = 1000;
      gain.gain.setValueAtTime(0.1, this.ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, this.ctx.currentTime + 0.05);
      osc.start();
      osc.stop(this.ctx.currentTime + 0.05);
    };
    this.metroIntervalId = setInterval(click, 60000 / this.bpm);
    click(); // immediate
  }

  stopMetronome() {
    if (this.metroIntervalId) clearInterval(this.metroIntervalId);
    this.metroIntervalId = null;
  }

  toggleRecord() {
    const track = this.tracks[this.currentTrack];
    track.isRecording = !track.isRecording;
    if (track.isRecording) {
      track.events = [];
      this.step = 0;
      document.getElementById('record-btn').textContent = 'Stop Rec';
      document.getElementById('record-btn').style.background = '#c33';
    } else {
      document.getElementById('record-btn').textContent = 'Record';
      document.getElementById('record-btn').style.background = '';
      // Optionally start playing this track
    }
    this.updateStatus();
  }

  // Called from the main trigger path when user hits a key/touch
  onUserTrigger(hash) {
    if (!this.tracks[this.currentTrack].isRecording) return;
    // Quantize to nearest step
    const step = this.step % this.tracks[this.currentTrack].length;
    this.tracks[this.currentTrack].events.push({ step, hash });
    this.updateStatus();
  }

  play() {
    if (this.isPlaying) return;
    this.isPlaying = true;
    this.step = 0;
    const stepMs = this.getStepDuration();
    this.intervalId = setInterval(() => {
      this.step++;
      this.tracks.forEach((track, i) => {
        if (!track.isPlaying && track.events.length === 0) return;
        track.events.forEach(ev => {
          if (ev.step === (this.step % track.length)) {
            if (this.triggerFn) this.triggerFn(ev.hash);
          }
        });
      });
    }, stepMs);
    document.getElementById('play-btn').textContent = 'Playing...';
    this.updateStatus();
  }

  stop() {
    this.isPlaying = false;
    if (this.intervalId) clearInterval(this.intervalId);
    this.intervalId = null;
    document.getElementById('play-btn').textContent = 'Play All';
    this.updateStatus();
  }

  clearTrack(index) {
    this.tracks[index].events = [];
    this.tracks[index].isRecording = false;
    this.updateStatus();
  }

  clearAll() {
    this.tracks.forEach((_, i) => this.clearTrack(i));
    this.stop();
  }

  restartIfPlaying() {
    if (this.isPlaying) {
      this.stop();
      this.play();
    }
    if (this.metronomeOn) {
      this.stopMetronome();
      this.startMetronome();
    }
  }
}

export const sequencer = new Sequencer();

// Hook into global so index.js can wire it
window.PatatapSequencer = sequencer;
