// AudioBuffers are independent of a live context. The worker can warm the
// bank while the title is up without opening a device or needing permission.
export class Bank {
  private clips = new Map<string, AudioBuffer[]>();
  bytes = 0;
  complete = false;
  readonly ready: Promise<void>;

  constructor(rate = 48000) {
    const worker = new Worker(new URL('./render.worker.ts', import.meta.url), { type: 'module' });
    this.ready = new Promise<void>((resolve, reject) => {
      worker.onerror = e => { worker.terminate(); reject(new Error(e.message)); };
      worker.onmessage = ({ data }) => {
        if (!data) {
          worker.terminate();
          this.complete = true;
          resolve();
          return;
        }
        const { key, samples, rate } = data;
        const buffer = new AudioBuffer({ length: samples.length, sampleRate: rate, numberOfChannels: 1 });
        buffer.copyToChannel(samples, 0);
        this.bytes += samples.byteLength;
        const clips = this.clips.get(key);
        if (clips) clips.push(buffer);
        else this.clips.set(key, [buffer]);
      };
      worker.postMessage(rate);
    });
  }

  get(key: string, take = 0) {
    const clips = this.clips.get(key);
    return clips?.[take % clips.length];
  }
}
