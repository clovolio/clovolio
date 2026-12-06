/** State carried from check-in → review → realign within one browser tab. */
import type { Review } from '../api/types.ts';

export interface PlanChoice {
  option: 'move' | 'save' | 'lower';
  months: number;
  note: string;
}

class CheckinFlow {
  month = $state<string | null>(null);
  version = $state<number | null>(null);
  review = $state<Review | null>(null);
  moves = $state<Record<string, string>>({});
  plans = $state<Record<string, PlanChoice>>({});

  start(month: string, version: number) {
    if (this.month !== month) {
      this.moves = {};
      this.plans = {};
    }
    this.month = month;
    this.version = version;
    this.review = null;
  }
  clear() {
    this.month = null;
    this.version = null;
    this.review = null;
    this.moves = {};
    this.plans = {};
  }
}

export const flow = new CheckinFlow();
