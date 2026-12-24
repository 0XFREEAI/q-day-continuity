const canvas = document.querySelector("#field"),
  ctx = canvas.getContext("2d"),
  button = document.querySelector("#motion");
const reduced = matchMedia("(prefers-reduced-motion: reduce)");
let playing = !reduced.matches,
  visible = true,
  angle = -0.37,
  tilt = 0.83,
  time = 0,
  last = 0,
  frame,
  drag,
  step = 0;
const { sin, cos, PI } = Math,
  tau = 2 * PI;
function draw() {
  const w = canvas.width,
    h = canvas.height,
    s = Math.min(w / 540, h / 460);
  ctx.setTransform(s, 0, 0, s, w / 2, h / 2);
  ctx.clearRect(-w / s, -h / s, (2 * w) / s, (2 * h) / s);
  const a = angle + 0.12 * sin(time * 0.3),
    b = tilt + 0.08 * sin(time * 0.52);
  function project(x, y, z) {
    const v = y * cos(b) - z * sin(b),
      d = y * sin(b) + z * cos(b),
      p = 920 / (920 - d);
    return [(x * cos(a) - v * sin(a)) * p, (x * sin(a) + v * cos(a)) * p, d];
  }
  function line(points, color, width) {
    ctx.beginPath();
    for (const [x, y] of points) ctx.lineTo(x, y);
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.stroke();
  }
  const rings = [];
  for (let i = 0; i < 136; i++) {
    const u = (i * tau) / 136,
      phase = 3 * u - time - step * 1.3,
      R = 154 + 10 * sin(2 * u + time),
      r = 46 + 14 * cos(phase),
      z = 37 * sin(phase);
    const points = [];
    for (let j = 0; j <= 56; j++) {
      const v = (j * tau) / 56,
        d = R + r * cos(v);
      points.push(project(d * cos(u), d * sin(u), z + r * sin(v)));
    }
    const k = 0.5 + 0.5 * cos(u + 0.22),
      light = Math.pow(0.5 + 0.5 * cos(u - time * 0.8), 16);
    rings.push({
      points,
      d: project(R * cos(u), R * sin(u), z)[2],
      color:
        "rgb(" +
        [
          70 + 111 * k + light * 60,
          255 - 128 * k + light * 80,
          195 + 60 * k,
        ].join(",") +
        ")",
      light,
    });
  }
  rings.sort((a, b) => a.d - b.d);
  function crystal() {
    const vertices = [];
    for (const z of [-1, 1])
      for (let i = 0; i < 4; i++) {
        const f = (i * PI) / 2 + time * 0.38 + step * 0.6;
        vertices.push(project(39 * cos(f), 39 * sin(f), z * 27));
      }
    ctx.globalAlpha = 0.94;
    ctx.shadowBlur = 18 * s;
    ctx.shadowColor = "#65ffd7";
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4;
      line(
        [
          vertices[i],
          vertices[j],
          vertices[j + 4],
          vertices[i + 4],
          vertices[i],
        ],
        i % 2 ? "#98ffe6" : "#bdaaff",
        1.65,
      );
      ctx.fillStyle = "#69eeff16";
      ctx.fill();
    }
    ctx.shadowBlur = 0;
  }
  let center = false;
  for (const ring of rings) {
    if (!center && ring.d > 0) {
      crystal();
      center = true;
    }
    ctx.globalAlpha = Math.min(1, 0.62 + ring.d / 490 + ring.light * 0.35);
    line(ring.points, ring.color, 1.25 + ring.light * 0.6);
  }
  ctx.globalAlpha = 1;
}
function tick(now) {
  if (now - last >= 32) {
    time += Math.min(50, now - last) * 0.00065;
    last = now;
    draw();
  }
  frame = requestAnimationFrame(tick);
}
function sync() {
  cancelAnimationFrame(frame);
  draw();
  button.textContent = playing ? "Ⅱ Pause" : "▷ Play";
  button.setAttribute(
    "aria-label",
    playing ? "Pause animation" : "Play animation",
  );
  document.body.classList.toggle("paused", !playing);
  if (playing && visible && !document.hidden)
    frame = requestAnimationFrame(tick);
}
new ResizeObserver(() => {
  const d = Math.min(2, devicePixelRatio);
  canvas.width = Math.round(canvas.clientWidth * d);
  canvas.height = Math.round(canvas.clientHeight * d);
  draw();
}).observe(canvas);
new IntersectionObserver(([e]) => {
  visible = e.isIntersecting;
  sync();
}).observe(canvas);
document.addEventListener("visibilitychange", sync);
button.onclick = () => {
  playing = !playing;
  sync();
};
reduced.onchange = () => {
  playing = !reduced.matches;
  sync();
};
canvas.onpointerdown = (e) => {
  canvas.setPointerCapture(e.pointerId);
  drag = [e.clientX, e.clientY];
};
canvas.onlostpointercapture = () => (drag = null);
function rotate(x, y) {
  angle += x;
  tilt = Math.min(1.45, Math.max(-1.45, tilt + y));
  draw();
}
canvas.onpointermove = (e) => {
  if (drag) {
    rotate((e.clientX - drag[0]) * 0.009, (e.clientY - drag[1]) * 0.009);
    drag = [e.clientX, e.clientY];
  }
};
canvas.onkeydown = (e) => {
  if (e.key.startsWith("Arrow")) {
    e.preventDefault();
    rotate(
      e.key === "ArrowLeft" ? -0.15 : e.key === "ArrowRight" ? 0.15 : 0,
      e.key === "ArrowDown" ? 0.15 : e.key === "ArrowUp" ? -0.15 : 0,
    );
  }
};
const stage = document.querySelector("#stage"),
  steps = document.querySelectorAll(".steps button");
const copy = [
  stage.textContent,
  "Stage the signed proof in five chunks. The vault takes custody of enrolled SOL and authority over the token account.",
  "The active recovery key authorizes the destination. The new wallet signs the claim. Early exit also needs a guardian quorum and a delay.",
  "Compare the lock and claim. Check the destination, SOL payout, token balance and new authority in the lab below.",
];
steps.forEach(
  (el, i) =>
    (el.onclick = () => {
      step = i;
      steps.forEach((x) => x.setAttribute("aria-pressed", String(el === x)));
      stage.textContent = copy[i];
      draw();
    }),
);
sync();
