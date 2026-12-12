/** Procedural ambience (filtered noise + soft bubbles). Starts only after a user gesture. */
export class Ambience {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private timer: number | null = null;

  get running() {
    return this.ctx?.state === "running";
  }

  async start(volume = 0.4) {
    if (!this.ctx) {
      const ctx = new AudioContext();
      const master = ctx.createGain();
      master.gain.value = 0;
      master.connect(ctx.destination);
      const buf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
      const d = buf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      const lp = ctx.createBiquadFilter();
      lp.type = "lowpass";
      lp.frequency.value = 380;
      const g = ctx.createGain();
      g.gain.value = 0.35;
      src.connect(lp).connect(g).connect(master);
      src.start();
      this.ctx = ctx;
      this.master = master;
      this.timer = window.setInterval(() => this.bubble(), 1800);
    }
    await this.ctx.resume();
    this.master!.gain.setTargetAtTime(volume, this.ctx.currentTime, 0.3);
  }

  private bubble() {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== "running" || Math.random() < 0.4) return;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    const f = 500 + Math.random() * 600;
    o.frequency.setValueAtTime(f, ctx.currentTime);
    o.frequency.exponentialRampToValueAtTime(f * 1.8, ctx.currentTime + 0.12);
    g.gain.setValueAtTime(0.0001, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.06, ctx.currentTime + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.15);
    o.connect(g).connect(this.master!);
    o.start();
    o.stop(ctx.currentTime + 0.2);
  }

  async stop() {
    if (!this.ctx) return;
    this.master!.gain.setTargetAtTime(0, this.ctx.currentTime, 0.1);
    await this.ctx.suspend();
  }

  dispose() {
    if (this.timer) clearInterval(this.timer);
    void this.ctx?.close();
    this.ctx = null;
  }
}
