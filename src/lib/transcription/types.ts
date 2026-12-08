/** Uma transcrição ao vivo: recebe pedaços de áudio PCM 16 kHz mono 16-bit enquanto a pessoa fala. */
export interface LiveTranscription {
  /** Envia o próximo pedaço de áudio (na ordem). */
  push(chunk: Buffer): void;
  /** Texto confirmado até agora + trecho ainda provisório. */
  snapshot(): { final: string; partial: string };
  /** Encerra o áudio e aguarda o texto final. */
  finish(): Promise<string>;
  /** Descarta tudo. */
  abort(): void;
}

export type TranscriptionProvider = (opts: { sampleRate: number; language: string }) => Promise<LiveTranscription>;

/** Fila assíncrona: os pedaços chegam por requisições HTTP e são consumidos pelo stream. */
export class AsyncQueue<T> implements AsyncIterable<T> {
  private items: T[] = [];
  private waiters: ((r: IteratorResult<T>) => void)[] = [];
  private ended = false;

  push(item: T) {
    if (this.ended) return;
    const w = this.waiters.shift();
    if (w) w({ value: item, done: false });
    else this.items.push(item);
  }

  end() {
    this.ended = true;
    for (const w of this.waiters.splice(0)) w({ value: undefined, done: true });
  }

  [Symbol.asyncIterator](): AsyncIterator<T> {
    return {
      next: () => {
        if (this.items.length) return Promise.resolve({ value: this.items.shift()!, done: false });
        if (this.ended) return Promise.resolve({ value: undefined, done: true });
        return new Promise((resolve) => this.waiters.push(resolve));
      },
    };
  }
}

export function joinText(parts: string[]) {
  return parts.join(" ").replace(/\s+/g, " ").trim();
}
