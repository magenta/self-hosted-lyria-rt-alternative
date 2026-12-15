/**
 * Dev server for one app with hot reload, proxying to a running MRT2 server:
 *
 *   APP=promptdj npm run dev            # then open http://localhost:5173/apps/promptdj/
 *   MRT_SERVER=http://127.0.0.1:8080    # where `python -m app.server` listens
 */
import { appConfig } from './apps.config.mjs';

export default appConfig(process.env.APP || 'promptdj', {
  serverUrl: process.env.MRT_SERVER || 'http://127.0.0.1:8080',
});
