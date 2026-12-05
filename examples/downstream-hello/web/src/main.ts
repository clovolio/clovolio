// Downstream web entry: core routes + one page, plus two UI slots. Uses only public exports.
import '@clovolio/web/styles';
import { coreRoutes, mountApp, type RouteDef } from '@clovolio/web';
import HelloCard from './HelloCard.svelte';
import HelloNav from './HelloNav.svelte';

const routes: RouteDef[] = [
  ...coreRoutes,
  { path: '/hello', guard: 'auth', load: () => import('./HelloPage.svelte') },
];

mountApp({
  target: document.getElementById('app')!,
  routes,
  slots: { 'nav.extra': [HelloNav], 'settings.sections': [HelloCard] },
  features: { hello: true },
});
