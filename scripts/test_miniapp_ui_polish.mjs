import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const root = new URL("../", import.meta.url);
const [html, css, sound, appStyles] = await Promise.all([
  readFile(new URL("miniapp/index.html", root), "utf8"),
  readFile(new URL("miniapp/comfort-motion.css", root), "utf8"),
  readFile(new URL("miniapp/sound.js", root), "utf8"),
  readFile(new URL("miniapp/styles.css", root), "utf8"),
]);

assert.match(html, /id="soundToggle"/);
assert.match(html, /styles\\.css\\?v=assistant-shortcut-20261225/);
assert.match(html, /aria-label="AI-фитнес-ассистент"/);
assert.match(html, /https:\/\/t\.me\/SashaUpFitnessBot\?start=miniapp_assistant/);
assert.match(html, /Нужен совет по тренировкам/);
assert.match(html, /href="\.\/comfort-motion\.css\?v=/);
assert.match(html, /src="\.\/sound\.js\?v=/);
assert.ok(html.indexOf('src="./app.js') < html.indexOf('src="./sound.js'));
assert.match(sound, /aria-pressed/);
assert.match(sound, /AudioContext/);
assert.match(sound, /localStorage/);
assert.match(sound, /addEventListener\("click"/);
assert.doesNotMatch(sound, /\.play\(/);
assert.match(css, /env\(safe-area-inset-bottom\)/);
assert.match(css, /prefers-reduced-motion/);
assert.match(css, /minmax\(0,1fr\)/);
assert.match(appStyles, /\.assistant-shortcut/);
assert.match(appStyles, /prefers-reduced-motion/);

console.log("Mini App UI polish and optional sound contract passed.");
