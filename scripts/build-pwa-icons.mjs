import { mkdir, readFile, writeFile } from "node:fs/promises";
import { chromium } from "@playwright/test";

const art = await readFile("public/favicon.svg", "utf8");
const inner = art.replace(/^<svg[^>]*>/, "").replace(/<\/svg>\s*$/, "");
const badge = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" fill="#07131c"/><g transform="translate(32 34.5) scale(0.61) translate(-32 -32)">${inner}</g></svg>`;

const browser = await chromium.launch();
const page = await browser.newPage();

async function render(svg, size) {
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(
    `<body style="margin:0;background:transparent">${svg.replace("<svg", `<svg width="${size}" height="${size}" style="display:block"`)}</body>`
  );
  return page.screenshot({ omitBackground: true });
}

function ico(png, size) {
  const header = Buffer.alloc(22);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(1, 4);
  header.writeUInt8(size, 6);
  header.writeUInt8(size, 7);
  header.writeUInt16LE(1, 10);
  header.writeUInt16LE(32, 12);
  header.writeUInt32LE(png.length, 14);
  header.writeUInt32LE(22, 18);
  return Buffer.concat([header, png]);
}

await mkdir("public/icons", { recursive: true });
for (const size of [192, 512]) {
  await writeFile(`public/icons/shield-${size}.png`, await render(art, size));
  await writeFile(
    `public/icons/shield-maskable-${size}.png`,
    await render(badge, size)
  );
}
await writeFile("public/apple-touch-icon.png", await render(badge, 180));
await writeFile("public/favicon.ico", ico(await render(art, 32), 32));
await browser.close();
