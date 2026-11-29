/**
 * Generic pre-allocated object pool.
 * Zero-allocation during runtime loops.
 */
export class Pool<T> {
  private readonly items: T[];
  private count: number;

  constructor(factory: () => T, size: number) {
    this.items = new Array(size);
    for (let i = 0; i < size; i++) {
      this.items[i] = factory();
    }
    this.count = size;
  }

  public acquire(): T | null {
    if (this.count > 0) {
      this.count--;
      return this.items[this.count];
    }
    return null;
  }

  public release(item: T): void {
    if (this.count < this.items.length) {
      this.items[this.count] = item;
      this.count++;
    }
  }

  public get available(): number {
    return this.count;
  }

  public get capacity(): number {
    return this.items.length;
  }
}
