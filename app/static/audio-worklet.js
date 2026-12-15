/**
 * Lock-free stereo PCM16 ring-buffer AudioWorkletProcessor for MRT2 streaming.
 *
 * Receives interleaved Int16 stereo PCM chunks at 48 kHz from the main thread,
 * pre-buffers before opening the audio gate to absorb network jitter, and
 * applies short fade ramps on start / pause / underrun to avoid clicks.
 *
 * Messages in:  {type: 'pcm16', buffer}, {type: 'play'}, {type: 'pause'},
 *               {type: 'flush'}
 * Messages out: {type: 'stats', bufferedMs, underruns},
 *               {type: 'started'} (gate opened), {type: 'underrun'}
 */

class PcmStreamProcessor extends AudioWorkletProcessor {
  constructor(options) {
    super();
    const opts = (options && options.processorOptions) || {};
    this.sampleRateHz = opts.sampleRate || sampleRate || 48000;
    this.channels = 2;
    // 8 seconds of stereo ring buffer capacity.
    this.capacityFrames = Math.floor(this.sampleRateHz * 8);
    this.ringL = new Float32Array(this.capacityFrames);
    this.ringR = new Float32Array(this.capacityFrames);
    this.readIdx = 0;
    this.writeIdx = 0;
    this.availableFrames = 0;

    // Wait for this much buffered audio before (re)starting playback.
    this.prebufferFrames = Math.floor(this.sampleRateHz * (opts.prebufferSec || 0.3));
    // If latency drifts above this, drop the oldest audio back to `trimTo`.
    this.maxLatencyFrames = Math.floor(this.sampleRateHz * 3.0);
    this.trimToFrames = Math.floor(this.sampleRateHz * 1.0);

    this.playing = false;
    this.gateOpen = false;
    this.flushPending = false;
    this.gain = 0.0;
    this.underruns = 0;
    this.reportCounter = 0;

    this.port.onmessage = (event) => {
      const msg = event.data;
      if (!msg) return;
      if (msg.type === 'pcm16') {
        if (this.playing) this._pushInt16(new Int16Array(msg.buffer));
      } else if (msg.type === 'play') {
        this.playing = true;
        this.flushPending = false;
      } else if (msg.type === 'pause') {
        // Fade out in process(), then drop any stale buffered audio.
        this.playing = false;
        this.flushPending = true;
      } else if (msg.type === 'flush' || msg.type === 'reset') {
        this._clear();
      }
    };
  }

  _clear() {
    this.readIdx = 0;
    this.writeIdx = 0;
    this.availableFrames = 0;
    this.gateOpen = false;
    this.gain = 0.0;
    this.flushPending = false;
  }

  _pushInt16(int16Interleaved) {
    const frames = Math.floor(int16Interleaved.length / this.channels);
    const scale = 1.0 / 32768.0;
    for (let i = 0; i < frames; i++) {
      this.ringL[this.writeIdx] = int16Interleaved[i * 2] * scale;
      this.ringR[this.writeIdx] = int16Interleaved[i * 2 + 1] * scale;
      this.writeIdx = (this.writeIdx + 1) % this.capacityFrames;
      if (this.availableFrames < this.capacityFrames) {
        this.availableFrames++;
      } else {
        this.readIdx = (this.readIdx + 1) % this.capacityFrames;
      }
    }
    // Keep playback latency bounded if the server runs far ahead.
    if (this.availableFrames > this.maxLatencyFrames) {
      const drop = this.availableFrames - this.trimToFrames;
      this.readIdx = (this.readIdx + drop) % this.capacityFrames;
      this.availableFrames -= drop;
    }
  }

  process(_inputs, outputs) {
    const output = outputs[0];
    if (!output || output.length === 0) return true;
    const outL = output[0];
    const outR = output.length > 1 ? output[1] : null;
    const blockLen = outL.length;

    if (this.playing && !this.gateOpen && this.availableFrames >= this.prebufferFrames) {
      this.gateOpen = true;
      this.port.postMessage({ type: 'started' });
    }

    const fadeStep = 1.0 / 480.0; // ~10 ms click-free ramp at 48 kHz

    if (!this.playing || !this.gateOpen || this.availableFrames < blockLen) {
      if (this.playing && this.gateOpen && this.availableFrames < blockLen) {
        this.underruns++;
        this.gateOpen = false;
        this.port.postMessage({ type: 'underrun', underruns: this.underruns });
      }
      for (let i = 0; i < blockLen; i++) {
        this.gain = Math.max(0.0, this.gain - fadeStep);
        if (this.availableFrames > 0 && this.gain > 0.0) {
          outL[i] = this.ringL[this.readIdx] * this.gain;
          if (outR) outR[i] = this.ringR[this.readIdx] * this.gain;
          this.readIdx = (this.readIdx + 1) % this.capacityFrames;
          this.availableFrames--;
        } else {
          outL[i] = 0.0;
          if (outR) outR[i] = 0.0;
        }
      }
      if (this.flushPending && this.gain <= 0.0) {
        this._clear();
      }
    } else {
      for (let i = 0; i < blockLen; i++) {
        this.gain = Math.min(1.0, this.gain + fadeStep);
        outL[i] = this.ringL[this.readIdx] * this.gain;
        if (outR) outR[i] = this.ringR[this.readIdx] * this.gain;
        this.readIdx = (this.readIdx + 1) % this.capacityFrames;
      }
      this.availableFrames -= blockLen;
    }

    // Periodically report buffer health (~8 Hz).
    this.reportCounter += blockLen;
    if (this.reportCounter >= 6000) {
      this.reportCounter = 0;
      this.port.postMessage({
        type: 'stats',
        bufferedMs: Math.round((this.availableFrames / this.sampleRateHz) * 1000),
        underruns: this.underruns,
      });
    }

    return true;
  }
}

registerProcessor('pcm-stream-processor', PcmStreamProcessor);
