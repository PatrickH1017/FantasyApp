// Rasterizes public/icon.svg into the PNG sizes the manifest and iOS need.
//   npm run icons
// Re-run after changing the SVG. (sharp is a devDependency only for this.)
import { mkdir, readFile, writeFile } from "node:fs/promises";
import sharp from "sharp";

const SIZES: { file: string; size: number }[] = [
  { file: "public/icon-192.png", size: 192 },
  { file: "public/icon-512.png", size: 512 },
  { file: "src/app/apple-icon.png", size: 180 }, // Next serves this as the apple-touch-icon
];

async function main() {
  const svg = await readFile("public/icon.svg");
  await mkdir("public", { recursive: true });
  for (const { file, size } of SIZES) {
    await writeFile(file, await sharp(svg, { density: 384 }).resize(size, size).png().toBuffer());
    console.log(`wrote ${file}`);
  }
}
main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
