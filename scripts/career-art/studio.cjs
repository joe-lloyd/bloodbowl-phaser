const fs = require("node:fs"), path = require("node:path");
const { chromium } = require("@playwright/test");

const dir = __dirname, out = path.join(dir, "out"), queue = path.join(dir, "queue");
fs.mkdirSync(out, { recursive: true });
fs.mkdirSync(queue, { recursive: true });
const wait = ms => new Promise(done => { setTimeout(done, ms); });

async function render(browser, name) {
  const page = await browser.newPage();
  const problems = [];
  page.on("pageerror", e => problems.push(e.stack));
  await page.setContent("<!doctype html><body></body>");
  for (const file of ["ink.js", "kit.js", name + ".js"]) {
    const full = path.join(dir, file);
    if (fs.existsSync(full)) await page.addScriptTag({ content: fs.readFileSync(full, "utf8") });
  }
  try {
    const url = await page.evaluate(() => globalThis.draw().toDataURL("image/png"));
    fs.writeFileSync(path.join(out, name + ".png"), Buffer.from(url.split(",")[1], "base64"));
  } catch (e) { problems.push(String(e)); }
  await page.close();
  fs.writeFileSync(path.join(out, name + ".log"), problems.join("\n") || "ok");
}

(async () => {
  const browser = await chromium.launch();
  console.log("studio ready");
  const stop = Date.now() + 110 * 60_000;
  while (Date.now() < stop) {
    for (const name of fs.readdirSync(queue)) {
      if (name === "stop") { fs.unlinkSync(path.join(queue, name)); await browser.close(); return; }
      fs.unlinkSync(path.join(queue, name));
      const t = Date.now();
      await render(browser, name);
      console.log(name, Date.now() - t, "ms");
    }
    await wait(150);
  }
  await browser.close();
})();
