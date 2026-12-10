import { createBrowserPlatform } from './platform/browser.js';
import { startGame } from './game/game.js';
const platform = createBrowserPlatform();
startGame(platform).then(g => { window.__game = g; }).catch(e => { console.error(e); });
