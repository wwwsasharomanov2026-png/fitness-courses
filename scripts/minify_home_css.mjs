import { readFile, writeFile } from "node:fs/promises";
import { transform } from "lightningcss";

const sourcePath = "home-visual-system.css";
const outputPath = "home-visual-system.min.css";
const source = await readFile(sourcePath);
const result = transform({
  filename: sourcePath,
  code: source,
  minify: true,
});
await writeFile(outputPath, result.code);
const outputBytes = result.code.byteLength;
if (outputBytes >= source.byteLength) {
  throw new Error(`Minified stylesheet is not smaller: ${source.byteLength} -> ${outputBytes} bytes.`);
}
console.log(`Homepage CSS optimized: ${source.byteLength.toLocaleString()} -> ${outputBytes.toLocaleString()} bytes (${(100 * (1 - outputBytes / source.byteLength)).toFixed(1)}% smaller).`);
for (const warning of result.warnings || []) {
  console.warn(`CSS optimizer warning: ${warning.message}`);
}
