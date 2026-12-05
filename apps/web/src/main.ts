import './styles/app.ts';
import { mountApp } from './lib/mount.ts';
import { coreRoutes } from './routes.ts';

mountApp({ target: document.getElementById('app')!, routes: coreRoutes });
