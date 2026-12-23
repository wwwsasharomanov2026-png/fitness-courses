import { readFile, writeFile } from "node:fs/promises";
import { transform } from "lightningcss";

const stylesheets = [
  ["home-visual-system.css", "home-visual-system.min.css", "Homepage visual CSS"],
  ["home-base.css", "home-base.min.css", "Homepage base CSS"],
];

for (const [sourcePath, outputPath, label] of stylesheets) {
  const source = await readFile(sourcePath);
  const result = transform({
    filename: sourcePath,
    code: source,
    minify: true,
  });
  await writeFile(outputPath, result.code);
  const outputBytes = result.code.byteLength;
  if (outputBytes >= source.byteLength) {
    throw new Error(
      `${label} is not smaller after minification: ${source.byteLength} -> ${outputBytes} bytes.`,
    );
  }
  console.log(
    `${label} optimized: ${source.byteLength.toLocaleString()} -> ${outputBytes.toLocaleString()} bytes (${(100 * (1 - outputBytes / source.byteLength)).toFixed(1)}% smaller).`,
  );
  for (const warning of result.warnings || []) {
    console.warn(`${label} optimizer warning: ${warning.message}`);
  }
}
