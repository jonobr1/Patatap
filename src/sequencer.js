// Patatap Sequencer & Metronome
// Non-destructive multi-track loop recorder + metronome.

class Sequencer {
  constructor() {
    this.bpm = 120;
    this.metronomeOn = false;
    this.tracks = Array.from({ length: 8 }, () => ({
      events: [], // [{ step: number, hash: string }]
      isRecording: false,
      length: 16 // 16th notes per bar
    }));
    this.currentTrack = 0;
    this.isPlaying = false;
    this.step = 0;
    this.intervalId = null;
    this.metroIntervalId = null;
    this.triggerFn = null;
    this.ctx = null;
    this.lastStepTime = 0;

    this.initUI();
  }

  setTrigger(fn) {
    this.triggerFn = fn;
  }

  setAudioContext(ctx) {
    this.ctx = ctx;
  }

  initUI() {
    if (document.getElementById('sequencer-panel')) return;

    const panel = document.createElement('div');
    panel.id = 'sequencer-panel';
    panel.innerHTML = `
      <div style="position:fixed; bottom:16px; right:16px; background:rgba(20,20,20,0.85); color:#eee; padding:14px 16px; border-radius:14px; font-family:-apple-system,BlinkMacSystemFont,sans-serif; font-size:13px; z-index:10000; min-width:240px; backdrop-filter:blur(10px); box-shadow:0 8px 32px rgba(0,0,0,0.4);">
        <div style="font-weight:600; margin-bottom:10px; letter-spacing:0.3px;">Metronome & Looper</div>
        <div style="display:flex; gap:8px; align-items:center; margin-bottom:8px;">
          <label>BPM <input id="bpm" type="number" min="40" max="200" value="120" style="width:56px; background:#333; color:#fff; border:1px solid #555; border-radius:6px; padding:2px 6px;"></label>
          <button id="metro-toggle" style="flex:1; background:#444; color:#fff; border:none; border-radius:6px; padding:6px 10px; cursor:pointer;">Metro Off</button>
        </div>
        <div style="display:flex; gap:6px; margin-bottom:8px;">
          <select id="track-select" style="flex:1; background:#333; color:#fff; border:1px solid #555; border-radius:6px; padding:4px;">
            ${Array.from({length:8}, (_,i) => `<option value="${i}">Track ${i+1}</option>`).join('')}
          </select>
          <button id="record-btn" style="background:#555; color:#fff; border:none; border-radius:6px; padding:6px 10px; cursor:pointer;">Record</button>
          <button id="clear-track" style="background:#444; color:#fff; border:none; border-radius:6px; padding:6px 8px; cursor:pointer;">Clear</button>
        </div>
        <div style="display:flex; gap:6px;">
          <button id="play-btn" style="flex:1; background:#2a6; color:#fff; border:none; border-radius:6px; padding:8px; cursor:pointer; font-weight:600;">Play</button>
          <button id="stop-btn" style="flex:1; background:#555; color:#fff; border:none; border-radius:6px; padding:8px; cursor:pointer;">Stop</button>
          <button id="clear-all" style="background:#a33; color:#fff; border:none; border-radius:6px; padding:8px; cursor:pointer;">Clear All</button>
        </div>
        <div id="status" style="margin-top:10px; font-size:11px; opacity:0.7; line-height:1.4;"></div>
      </div>
    `;
    document.body.appendChild(panel);

    document.getElementById('bpm').addEventListener('change', (e) => {
      this.bpm = Math.max(40, Math.min(200, parseInt(e.target.value) || 120));
      this.restartIfPlaying();
    });

    document.getElementById('metro-toggle').addEventListener('click', () => {
      this.metronomeOn = !this.metronomeOn;
      const btn = document.getElementById('metro-toggle');
      btn.textContent = this.metronomeOn ? 'Metro On' : 'Metro Off';
      btn.style.background = this.metronomeOn ? '#2a6' : '#444';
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
      const rec = track.isRecording ? 'REC' : 'ready';
      status.textContent = `Track ${this.currentTrack + 1} • ${track.events.length} hits • ${rec} • step ${this.step % 16}`;
    }
  }

  getStepDuration() {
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
      osc.frequency.value = 880;
      gain.gain.setValueAtTime(0.08, this.ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, this.ctx.currentTime + 0.04);
      osc.start();
      osc.stop(this.ctx.currentTime + 0.04);
    };
    const interval = 60000 / this.bpm;
    this.metroIntervalId = setInterval(click, interval);
    click();
  }

  stopMetronome() {
    if (this.metroIntervalId) clearInterval(this.metroIntervalId);
    this.metroIntervalId = null;
  }

  toggleRecord() {
    const track = this.tracks[this.currentTrack];
    track.isRecording = !track.isRecording;
    const btn = document.getElementById('record-btn');
    if (track.isRecording) {
      track.events = [];
      this.step = 0;
      btn.textContent = 'Stop Rec';
      btn.style.background = '#c33';
      if (!this.isPlaying) this.play(); // auto-start clock while recording
    } else {
      btn.textContent = 'Record';
      btn.style.background = '#555';
    }
    this.updateStatus();
  }

  onUserTrigger(hash) {
    const track = this.tracks[this.currentTrack];
    if (!track.isRecording || !hash) return;
    const step = this.step % track.length;
    // Avoid exact duplicates on same step
    if (!track.events.some(e => e.step === step && e.hash === hash)) {
      track.events.push({ step, hash });
    }
    this.updateStatus();
  }

  play() {
    if (this.isPlaying) return;
    this.isPlaying = true;
    this.step = 0;
    const stepMs = this.getStepDuration();
    this.intervalId = setInterval(() => {
      this.step++;
      const currentStep = this.step % 16;
      this.tracks.forEach((track) => {
        track.events.forEach(ev => {
          if (ev.step === currentStep && this.triggerFn) {
            this.triggerFn(ev.hash);
          }
        });
      });
      this.updateStatus();
    }, stepMs);
    document.getElementById('play-btn').textContent = 'Playing';
    document.getElementById('play-btn').style.background = '#1a5';
    this.updateStatus();
  }

  stop() {
    this.isPlaying = false;
    if (this.intervalId) clearInterval(this.intervalId);
    this.intervalId = null;
    const btn = document.getElementById('play-btn');
    if (btn) {
      btn.textContent = 'Play';
      btn.style.background = '#2a6';
    }
    this.updateStatus();
  }

  clearTrack(index) {
    this.tracks[index].events = [];
    this.tracks[index].isRecording = false;
    const btn = document.getElementById('record-btn');
    if (btn && index === this.currentTrack) {
      btn.textContent = 'Record';
      btn.style.background = '#555';
    }
    this.updateStatus();
  }

  clearAll() {
    this.tracks.forEach((_, i) => this.clearTrack(i));
    this.stop();
  }

  restartIfPlaying() {
    const wasPlaying = this.isPlaying;
    if (wasPlaying) this.stop();
    if (this.metronomeOn) {
      this.stopMetronome();
      this.startMetronome();
    }
    if (wasPlaying) this.play();
  }
}

export const sequencer = new Sequencer();
window.PatatapSequencer = sequencer;
