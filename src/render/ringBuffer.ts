/**
 * Buffer circular de tamanho fixo para os traçados temporais (ARCHITECTURE.md
 * Seção 5). Escrita sempre por índice circular — nunca `push`/`shift`, que
 * realocariam. Vive no main thread; recebe os lotes de amostras que o
 * worker publica a cada tick e absorve numa janela mais longa para desenho
 * (o worker só envia o incremento desde o último tick, não a janela toda).
 *
 * Fase 2: além do canal do VE (vVe/pVe) e da pressão aórtica (pAo), guarda
 * também o canal do VD (vVd/pVd) — necessário para o segundo loop P-V.
 */

/** ~4 ciclos a 75 bpm em resolução de solver (dt≈0,3ms) — ver ARCHITECTURE.md Seção 5. */
export const DEFAULT_RING_CAPACITY = 12000;

export interface RingSample {
  t: number;
  vVe: number;
  pVe: number;
  pAo: number;
  vVd: number;
  pVd: number;
}

export class RingBuffer {
  readonly capacity: number;
  private readonly t: Float32Array;
  private readonly vVe: Float32Array;
  private readonly pVe: Float32Array;
  private readonly pAo: Float32Array;
  private readonly vVd: Float32Array;
  private readonly pVd: Float32Array;
  private writeIndex = 0;
  private filledCount = 0;

  constructor(capacity: number = DEFAULT_RING_CAPACITY) {
    this.capacity = capacity;
    this.t = new Float32Array(capacity);
    this.vVe = new Float32Array(capacity);
    this.pVe = new Float32Array(capacity);
    this.pAo = new Float32Array(capacity);
    this.vVd = new Float32Array(capacity);
    this.pVd = new Float32Array(capacity);
  }

  push(t: number, vVe: number, pVe: number, pAo: number, vVd: number, pVd: number): void {
    this.t[this.writeIndex] = t;
    this.vVe[this.writeIndex] = vVe;
    this.pVe[this.writeIndex] = pVe;
    this.pAo[this.writeIndex] = pAo;
    this.vVd[this.writeIndex] = vVd;
    this.pVd[this.writeIndex] = pVd;
    this.writeIndex = (this.writeIndex + 1) % this.capacity;
    if (this.filledCount < this.capacity) this.filledCount++;
  }

  get length(): number {
    return this.filledCount;
  }

  /**
   * Percorre as amostras em ordem cronológica (mais antiga → mais nova).
   * `offsetFromNewest` permite iterar só as últimas N amostras.
   */
  forEach(callback: (s: RingSample) => void, limitToLastN?: number): void {
    const n = limitToLastN ? Math.min(limitToLastN, this.filledCount) : this.filledCount;
    const start = (this.writeIndex - n + this.capacity * 2) % this.capacity;
    for (let i = 0; i < n; i++) {
      const idx = (start + i) % this.capacity;
      callback({
        t: this.t[idx],
        vVe: this.vVe[idx],
        pVe: this.pVe[idx],
        pAo: this.pAo[idx],
        vVd: this.vVd[idx],
        pVd: this.pVd[idx],
      });
    }
  }

  /**
   * Percorre um intervalo de tempo `[tStart, tEnd]` (inclusive), em ordem
   * cronológica, buscando no máximo `lookback` amostras mais recentes
   * (evita varrer o buffer inteiro quando só precisamos de ~1-2 ciclos).
   */
  forEachInTimeRange(
    tStart: number,
    tEnd: number,
    lookback: number,
    callback: (s: RingSample) => void,
  ): void {
    const n = Math.min(lookback, this.filledCount);
    const start = (this.writeIndex - n + this.capacity * 2) % this.capacity;
    for (let i = 0; i < n; i++) {
      const idx = (start + i) % this.capacity;
      const t = this.t[idx];
      if (t >= tStart && t <= tEnd) {
        callback({
          t,
          vVe: this.vVe[idx],
          pVe: this.pVe[idx],
          pAo: this.pAo[idx],
          vVd: this.vVd[idx],
          pVd: this.pVd[idx],
        });
      }
    }
  }

  latest(): RingSample | null {
    if (this.filledCount === 0) return null;
    const idx = (this.writeIndex - 1 + this.capacity) % this.capacity;
    return {
      t: this.t[idx],
      vVe: this.vVe[idx],
      pVe: this.pVe[idx],
      pAo: this.pAo[idx],
      vVd: this.vVd[idx],
      pVd: this.pVd[idx],
    };
  }

  clear(): void {
    this.writeIndex = 0;
    this.filledCount = 0;
  }
}
