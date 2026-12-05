import '@fontsource/plus-jakarta-sans/400.css';
import '@fontsource/plus-jakarta-sans/500.css';
import '@fontsource/plus-jakarta-sans/600.css';
import '@fontsource/plus-jakarta-sans/700.css';
import '@fontsource/plus-jakarta-sans/800.css';
import './styles/base.css';
import { mountApp } from './lib/mount.ts';
import { coreRoutes } from './routes.ts';

mountApp({ target: document.getElementById('app')!, routes: coreRoutes });
