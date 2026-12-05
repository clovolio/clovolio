// Public API of @clovolio/web for downstream builds (doc 06 §16): mountApp, the core route table,
// layout and UI components, stores and helpers.
export { mountApp, type MountOptions } from './mount.ts';
export { coreRoutes } from '../routes.ts';
export type { RouteDef, NavEntry, Guard } from './router/types.ts';
export { navigate, router } from './router/router.svelte.ts';
export { default as Slot } from './Slot.svelte';
export type { Slots, SlotName, SlotComponent } from './slots.svelte.ts';
export { app } from './stores/app.svelte.ts';
export { api, unwrap, ApiError } from './api/client.ts';
export { m, fmt, locale } from './i18n.ts';
export { default as Button } from './ui/Button.svelte';
export { default as Card } from './ui/Card.svelte';
export { default as Badge } from './ui/Badge.svelte';
export { default as Chip } from './ui/Chip.svelte';
export { default as Icon } from './ui/Icon.svelte';
export { default as TextField } from './ui/TextField.svelte';
export { default as SelectField } from './ui/SelectField.svelte';
export { default as MoneyInput } from './ui/MoneyInput.svelte';
export { default as Segmented } from './ui/Segmented.svelte';
export { default as Note } from './ui/Note.svelte';
