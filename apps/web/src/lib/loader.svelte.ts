/** Simple page loader: loading → data | error, with retry (no client cache, doc 06 §9). */
import { errorText } from './labels.ts';

export class Loader<T> {
  data = $state<T | null>(null);
  error = $state<string | null>(null);
  loading = $state(true);
  private fn: () => Promise<T>;
  constructor(fn: () => Promise<T>) {
    this.fn = fn;
    void this.load();
  }
  async load() {
    this.loading = true;
    this.error = null;
    try {
      this.data = await this.fn();
    } catch (e) {
      this.error = errorText(e);
    } finally {
      this.loading = false;
    }
  }
}
