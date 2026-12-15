/**
 * Builds every app (or the ones named on the command line) into
 * app/static/apps/<name>/, where the MRT2 server serves them at /apps/<name>/.
 *
 *   npm install && npm run build            # all apps
 *   npm run build -- promptdj lyria-snake   # just these
 */
import { build } from 'vite';
import { APPS, appConfig } from './apps.config.mjs';

const requested = process.argv.slice(2);
for (const app of requested.length ? requested : APPS) {
  console.log(`\n▶ Building ${app} → /apps/${app}/`);
  await build({ ...appConfig(app), configFile: false, logLevel: 'warn' });
}
console.log('\nDone.');
