import assert from "node:assert/strict";

export async function checkFilm(browser, base, live = false) {
  const p = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = [];
  let downloads = 0;
  p.on("pageerror", (e) => errors.push(e.message));
  p.on("request", (req) => {
    if (req.url().endsWith("recovery.mp4")) downloads++;
  });
  if (!live)
    await p.route("https://api.devnet.solana.com/**", (r) => r.abort());
  try {
    await p.goto(base);
    await p.click(".film-jump");
    await p.waitForSelector("#recovery-film.in-view");
    await p.evaluate(() =>
      Promise.all(
        document
          .getAnimations()
          .filter((a) => a.animationName === "fee-rise")
          .map((a) => a.finished),
      ),
    );
    const film = p.locator("#film");
    assert.equal(downloads, 0);
    const ratio = await p.evaluate(() => {
      const widths = [...document.querySelectorAll(".fee-track div")].map(
        (n) => n.getBoundingClientRect().width,
      );
      return widths[1] / widths[0];
    });
    assert.ok(Math.abs(ratio - 265 / 410) < 0.001);
    await p.locator("#recovery-film").screenshot({
      path: "node_modules/film-desktop.png",
      animations: "disabled",
    });
    await p.click("#play-film");
    await p.waitForFunction(
      () => document.querySelector("#film").currentTime > 0.2,
      null,
      { timeout: 45000 },
    );
    assert.ok(Math.abs((await film.evaluate((v) => v.duration)) - 24) < 0.1);
    await film.evaluate((v) => (v.currentTime = 23.75));
    await p.waitForSelector("#play-film:visible", { timeout: 25000 });
    assert.ok(await p.isHidden("#film-error"));
    await p.emulateMedia({ reducedMotion: "reduce" });
    for (const width of [320, 390, 768, 840, 1024]) {
      await p.setViewportSize({ width, height: 820 });
      assert.ok(
        await p
          .locator("#recovery-film")
          .evaluate(
            (s) =>
              s.scrollWidth <= s.clientWidth &&
              !s.getAnimations({ subtree: true }).length,
          ),
        String(width),
      );
      if (width === 390)
        await p
          .locator("#recovery-film")
          .screenshot({ path: "node_modules/film-phone.png" });
    }
    await p.click("#play-film");
    await p.waitForFunction(() => !document.querySelector("#film").paused);
    await p.click("#film-proof");
    await p.waitForSelector(live ? "#certBody:visible" : "#retryCert:visible", {
      timeout: 30000,
    });
    assert.ok(await film.evaluate((v) => v.paused));
    if (live)
      assert.match(
        await p.innerText("#certStatus"),
        /Verified on devnet .*536,943,104/,
      );
    else assert.ok(await p.isHidden("#certBody"));
    await p.click("#dismiss");
    if (!live) {
      await p.route("**/recovery.mp4", (r) => r.abort());
      await p.reload();
      await p.click("#play-film");
      await p.waitForSelector("#film-error:visible", { timeout: 8000 });
      assert.ok(await p.isVisible("#play-film"));
      await p.unroute("**/recovery.mp4");
      await p.click("#play-film");
      await p.waitForFunction(
        () => document.querySelector("#film").currentTime > 0.2,
      );
      assert.ok(await p.isHidden("#film-error"));
    }
    assert.deepEqual(errors, []);
    console.log(
      "Film playback, replay, fee bars, responsive layouts, reduced motion and certificate checked",
      live ? "live" : "offline",
    );
  } finally {
    await p.close();
  }
}
