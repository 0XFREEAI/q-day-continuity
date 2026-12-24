// From demo/ after npm run build, run node render-readme.mjs with Chrome and FFmpeg.
import { chromium } from "playwright-core";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
process.chdir(fileURLToPath(new URL(".", import.meta.url)));
const out = "../.github/media/";
const browser = await chromium.launch({ channel: "chrome" });
try {
  const page = await browser.newPage();
  for (const family of ["display", "mono"]) {
    const data = await readFile("dist/" + family + ".woff2", "base64");
    await page.evaluate(
      async ([family, data]) => {
        const font = new FontFace(
          family,
          "url(data:font/woff2;base64," + data + ")",
          family === "display" ? { weight: "200 800" } : {},
        );
        document.fonts.add(await font.load());
      },
      [family, data],
    );
  }
  const encoder = spawn(
    "ffmpeg",
    [
      "-v",
      "error",
      "-y",
      "-f",
      "image2pipe",
      "-framerate",
      "16",
      "-i",
      "pipe:0",
      "-filter_complex",
      "split[a][b];[a]palettegen=max_colors=160[p];[b][p]paletteuse=dither=none:diff_mode=rectangle",
      "-loop",
      "0",
      out + "continuity.gif",
    ],
    { stdio: ["pipe", "inherit", "inherit"] },
  );
  const done = once(encoder, "close");
  for (let frame = 0; frame < 72; frame++) {
    const png = await page.evaluate((phase) => {
      const canvas = document.createElement("canvas");
      canvas.width = 1200;
      canvas.height = 370;
      const c = canvas.getContext("2d");
      const { sin, cos, PI } = Math,
        tau = 2 * PI,
        t = phase * tau;
      const mint = "#64f1c6",
        white = "#f2f7ff",
        gray = "#a4b4ce";
      function label(text, x, y, font, color) {
        c.font = font;
        c.fillStyle = color;
        c.fillText(text, x, y);
      }
      c.fillStyle = "#080e19";
      c.fillRect(0, 0, 1200, 370);
      c.fillStyle = "#273549";
      for (let x = 600; x < 1200; x += 20)
        for (let y = 5; y < 370; y += 20) c.fillRect(x, y, 1.4, 1.4);
      c.fillStyle = mint;
      c.fillRect(53, 53, 10, 10);
      label("SOLANA   /   DEVNET", 78, 65, "17px mono", mint);
      c.letterSpacing = "-4px";
      label("Q-Day Continuity", 48, 166, "750 73px display", white);
      c.letterSpacing = "0px";
      label("Post-quantum vault recovery", 53, 218, "500 32px display", gray);
      const stages = ["Enroll", "Lock", "Recover", "Verify"];
      for (let i = 0; i < 4; i++) {
        const x = 54 + i * 138;
        c.fillStyle = "#29384e";
        c.fillRect(x, 288, 126, 3);
        c.fillStyle = mint;
        c.fillRect(x, 288, 126 * Math.min(1, Math.max(0, phase * 4 - i)), 3);
        label(stages[i], x, 324, "19px mono", i <= phase * 4 ? white : gray);
      }
      // Project a travelling wave on a torus, drawing each cross-section in depth order.
      const rings = [];
      for (let i = 0; i < 104; i++) {
        const a = (tau * i) / 104,
          r = 48 + 16 * cos(3 * a - t),
          R = 134 + 11 * sin(2 * a + t);
        const points = [];
        for (let j = 0; j <= 72; j++) {
          const b = (tau * j) / 72,
            u = R + r * cos(b),
            x = u * cos(a),
            y = u * sin(a),
            z = r * sin(b) + 42 * sin(3 * a - t);
          const v = y * 0.66 - z * 0.751;
          points.push([
            904 + 1.22 * (x * 0.926 + v * 0.377),
            185 + 0.9 * (-x * 0.377 + v * 0.926),
          ]);
        }
        rings.push({
          points,
          depth: sin(a) * R * 0.751 + 28 * sin(3 * a - t),
          a,
        });
      }
      for (const { points, depth, a } of rings.sort(
        (a, b) => a.depth - b.depth,
      )) {
        const k = (1 + cos(a + 0.35)) / 2;
        c.strokeStyle =
          "rgb(" + [106 + 73 * k, 251 - 124 * k, 201 + 54 * k].join(",") + ")";
        c.globalAlpha = 0.62 + depth / 440;
        c.lineWidth = 1.55;
        c.beginPath();
        for (const [x, y] of points) c.lineTo(x, y);
        c.stroke();
      }
      c.globalAlpha = 1;
      label("ML-DSA-44", 474, 65, "17px mono", white);
      return canvas.toDataURL().split(",")[1];
    }, frame / 72);
    const bytes = Buffer.from(png, "base64");
    if (frame === 0) await writeFile(out + "still.png", bytes);
    if (!encoder.stdin.write(bytes)) await once(encoder.stdin, "drain");
  }
  encoder.stdin.end();
  if ((await done)[0] !== 0) throw Error("GIF encoding failed");
} finally {
  await browser.close();
}
