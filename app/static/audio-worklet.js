/**
 * Lock-free stereo PCM16 RingBuffer AudioWorkletProcessor for MRT2 live streaming.
 *
 * Receives interleaved Int16 stereo PCM chunks at 48 kHz from the main thread,
 * pre-buffers `prebufferFrames` before opening the audio gate to absorb cloud
 * jitter, and applies smooth fade ramps on startup/underrun to prevent clicks.
 */

class PcmStreamProcessor extends AudioWorkletProcessor {
  constructor(options) {
    super();
    const opts = (options && options.processorOptions) || {};
    this.sampleRateHz = opts.sampleRate || 48000;
    this.channels = 2;
    // 8 seconds of stereo ring buffer capacity.
    this.capacityFrames = Math.floor(this.sampleRateHz * 8);
    this.ringL = new Float32Array(this.capacityFrames);
    this.ringR = new Float32Array(this.capacityFrames);
    this.readIdx = 0;
    this.writeIdx = 0;
    this.availableFrames = 0;

    // Wait for ~280ms of buffered audio before starting playback.
    this.prebufferFrames = Math.floor(this.sampleRateHz * 0.28);
    // Drop oldest frames if latency drifts above 2.5 seconds.
    this.maxLatencyFrames = Math.floor(this.sampleRateHz * 2.5);

    this.playing = false;
    this.gateOpen = false;
    this.gain = 0.0;
    this.underruns = 0;
    this.reportCounter = 0;

    this.port.onmessage = (event) => {
      const msg = event.data;
      if (!msg) return;
      if (msg.type === 'pcm16') {
        this._pushInt16(new Int16Array(msg.buffer));
      } else if (msg.type === 'play') {
        this.playing = true;
      } else if (msg.type === 'pause') {
        this.playing = false;
        this.gateOpen = false;
      } else if (msg.type === 'reset') {
        this.readIdx = 0;
        this.writeIdx = 0;
        this.availableFrames = 0;
        this.gateOpen = false;
        this.gain = 0.0;
      }
    };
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
    // Keep playback latency bounded if server runs ahead.
    if (this.availableFrames > this.maxLatencyFrames) {
      const drop = this.availableFrames - Math.floor(this.sampleRateHz * 0.8);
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
    }

    const fadeStep = 1.0 / 480.0; // ~10ms smooth click-free ramp at 48 kHz

    if (!this.playing || !this.gateOpen || this.availableFrames < blockLen) {
      if (this.playing && this.gateOpen && this.availableFrames < blockLen) {
        this.underruns++;
        this.gateOpen = false;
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
