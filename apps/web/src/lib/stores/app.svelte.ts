/** App-wide state: server config (features), session and the summary used by the shell. */
import { api, unwrap } from '../api/client.ts';

export type Me = Awaited<ReturnType<typeof loadMe>>;
export type Config = Awaited<ReturnType<typeof loadConfig>>;
export type Summary = Awaited<ReturnType<typeof loadSummary>>;

const loadConfig = () => unwrap(api.GET('/api/v1/config'));
const loadMe = () => unwrap(api.GET('/api/v1/auth/me'));
const loadSummary = () => unwrap(api.GET('/api/v1/summary'));
const loadPrices = () => unwrap(api.GET('/api/v1/prices'));
export type PriceInfo = Awaited<ReturnType<typeof loadPrices>>;

const DISPLAY_KEY = 'clovolio.display';

class AppState {
  config = $state<Config | null>(null);
  me = $state<Me | null>(null);
  summary = $state<Summary | null>(null);
  prices = $state<PriceInfo | null>(null);
  /** "Show totals in": one of the base and display currencies (kept per browser). */
  displayCode = $state<string | null>(
    typeof localStorage === 'undefined' ? null : localStorage.getItem(DISPLAY_KEY),
  );
  ready = $state(false);
  /** Browser connectivity; offline disables inputs (doc 05 §14). */
  online = $state(typeof navigator === 'undefined' ? true : navigator.onLine);
  /** Extra feature flags from mountApp (merged over the server's). */
  extraFeatures = $state<Record<string, boolean>>({});

  features = $derived({ ...(this.config?.features ?? {}), ...this.extraFeatures });
  isOwner = $derived(this.me?.user.role === 'owner');
  /** Totals in the chosen currency (falls back to the base). */
  shown = $derived.by(() => {
    const list = this.summary?.inCurrencies ?? [];
    return list.find((c) => c.code === this.displayCode) ?? list[0] ?? null;
  });

  setDisplay(code: string) {
    this.displayCode = code;
    localStorage.setItem(DISPLAY_KEY, code);
  }

  async refreshPrices() {
    try {
      this.prices = await loadPrices();
    } catch {
      this.prices = null;
    }
  }

  async boot() {
    this.config = await loadConfig();
    if (!this.config.setupRequired) {
      try {
        this.me = await loadMe();
      } catch {
        this.me = null;
      }
    }
    if (this.me) await Promise.all([this.refreshSummary(), this.refreshPrices()]);
    this.ready = true;
  }

  async refreshSummary() {
    try {
      this.summary = await loadSummary();
    } catch {
      this.summary = null;
    }
  }

  async signedIn(me: Me) {
    this.me = me;
    if (this.config) this.config = { ...this.config, setupRequired: false };
    await Promise.all([this.refreshSummary(), this.refreshPrices()]);
  }

  async logout() {
    await unwrap(api.POST('/api/v1/auth/logout'));
    this.me = null;
    this.summary = null;
  }
}

export const app = new AppState();
