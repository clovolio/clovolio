/** UI slots: named places where a downstream build inserts components (doc 06 §9, §16). */
import type { Component } from 'svelte';

/** Known slot names; downstream may add more. */
export type SlotName =
  | 'nav.extra'
  | 'login.footer'
  | 'settings.sections'
  | 'platform.actions'
  | 'goals.after'
  | (string & {});

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type SlotComponent = Component<any>;
export type Slots = Partial<Record<SlotName, SlotComponent[]>>;

class SlotRegistry {
  slots = $state<Slots>({});
  set(s: Slots) {
    this.slots = s;
  }
  get(name: SlotName): SlotComponent[] {
    return this.slots[name] ?? [];
  }
}

export const slotRegistry = new SlotRegistry();
