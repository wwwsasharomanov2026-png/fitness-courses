import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const root = new URL("../", import.meta.url);
const [html, css, sound, app] = await Promise.all([
  readFile(new URL("miniapp/index.html", root), "utf8"),
  readFile(new URL("miniapp/comfort-motion.css", root), "utf8"),
  readFile(new URL("miniapp/sound.js", root), "utf8"),
  readFile(new URL("miniapp/app.js", root), "utf8"),
]);

assert.match(html, /id="soundToggle"/);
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


assert.match(app, /data-library-detail/);
assert.match(app, /function openExerciseDetails/);
assert.match(app, /dialog\.showModal/);
assert.match(app, /exercise-detail-close/);
assert.match(app, /setAttribute\("aria-labelledby","exerciseDetailTitle"\)/);
assert.match(app, /setAttribute\("aria-modal","true"\)/);
assert.match(app, /"Грудь": "https:\/\/images\.unsplash\.com/);
assert.match(app, /"Спина": "https:\/\/images\.unsplash\.com/);
assert.match(app, /"Ноги": "https:\/\/images\.unsplash\.com/);
assert.match(app, /"Плечи": "https:\/\/images\.unsplash\.com/);
assert.match(app, /"Руки": "https:\/\/images\.unsplash\.com/);
assert.match(app, /"Кор": "https:\/\/images\.unsplash\.com/);
assert.match(app, /"Кардио": "https:\/\/images\.unsplash\.com/);
assert.match(app, /EXERCISE_PHOTOS\[group\] \|\| EXERCISE_PHOTOS\["Грудь"\]/);
assert.match(css, /exercise-detail-dialog/);
assert.match(css, /exercise-card-visual/);

console.log("Mini App UI polish, exercise detail viewer and optional sound contract passed.");
