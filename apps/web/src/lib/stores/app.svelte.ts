/** App-wide state: server config (features), session and the summary used by the shell. */
import { api, unwrap } from '../api/client.ts';

export type Me = Awaited<ReturnType<typeof loadMe>>;
export type Config = Awaited<ReturnType<typeof loadConfig>>;
export type Summary = Awaited<ReturnType<typeof loadSummary>>;

const loadConfig = () => unwrap(api.GET('/api/v1/config'));
const loadMe = () => unwrap(api.GET('/api/v1/auth/me'));
const loadSummary = () => unwrap(api.GET('/api/v1/summary'));

class AppState {
  config = $state<Config | null>(null);
  me = $state<Me | null>(null);
  summary = $state<Summary | null>(null);
  ready = $state(false);
  /** Extra feature flags from mountApp (merged over the server's). */
  extraFeatures = $state<Record<string, boolean>>({});

  features = $derived({ ...(this.config?.features ?? {}), ...this.extraFeatures });
  isOwner = $derived(this.me?.user.role === 'owner');

  async boot() {
    this.config = await loadConfig();
    if (!this.config.setupRequired) {
      try {
        this.me = await loadMe();
      } catch {
        this.me = null;
      }
    }
    if (this.me) await this.refreshSummary();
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
    await this.refreshSummary();
  }

  async logout() {
    await unwrap(api.POST('/api/v1/auth/logout'));
    this.me = null;
    this.summary = null;
  }
}

export const app = new AppState();
