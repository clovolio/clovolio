import { locale } from '@clovolio/web';

const T = {
  en: {
    nav: 'Hello',
    title: 'Hello from a downstream build',
    card: 'This card is a settings.sections slot.',
  },
  id: {
    nav: 'Halo',
    title: 'Halo dari build turunan',
    card: 'Kartu ini adalah slot settings.sections.',
  },
};
export const t = () => T[locale()];
