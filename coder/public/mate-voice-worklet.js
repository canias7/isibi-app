// The microphone's sound in 40 ms pieces at 24 kHz for a Mate's voice chat (mate-voice.js), whatever rate the device runs at. In the audio thread.
class MateTap extends AudioWorkletProcessor {
  constructor() { super(); this.step = sampleRate / 24000; this.buf = new Float32Array(960); this.n = 0; this.sum = 0; this.cnt = 0; this.at = 0; }
  process(inputs) {
    const ch = inputs[0] && inputs[0][0]; if (!ch) return true;
    for (let i = 0; i < ch.length; i++) {
      this.sum += ch[i]; this.cnt++; this.at++;
      // (Each piece out is the mean of what came in for it; a slower device's pieces are repeated.)
      while (this.at >= this.step) { this.at -= this.step; if (this.cnt) this.last = this.sum / this.cnt; this.sum = 0; this.cnt = 0; this.buf[this.n++] = this.last; if (this.n === 960) { this.port.postMessage(this.buf.slice(0)); this.n = 0; } }
    }
    return true;
  }
}
registerProcessor('mate-tap', MateTap);
