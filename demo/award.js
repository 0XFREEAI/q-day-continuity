// Export at a fixed size independent of the display and device pixel ratio.
export function drawAward(canvas, r, sol) {
  const ctx = canvas.getContext("2d");
  const mint = "#71fbd4",
    lilac = "#be9aff",
    white = "#eff9ff",
    gray = "#9caec7";
  const text = (value, x, y, size, color = white, mono = false, max = 1450) => {
    ctx.fillStyle = color;
    ctx.font = mono ? "500 " + size + "px Plex" : "800 " + size + "px Manrope";
    ctx.fillText(value, x, y, max);
  };
  const background = ctx.createRadialGradient(1240, 345, 20, 1240, 345, 890);
  background.addColorStop(0, "#25214a");
  background.addColorStop(0.64, "#0b1723");
  background.addColorStop(1, "#080d15");
  ctx.fillStyle = background;
  ctx.fillRect(0, 0, 1600, 900);
  ctx.fillStyle = "#9affff21";
  for (let x = 32; x < 1600; x += 28)
    for (let y = 25; y < 900; y += 28) ctx.fillRect(x, y, 2, 2);
  const spectrum = ctx.createLinearGradient(970, 200, 1500, 540);
  spectrum.addColorStop(0, mint);
  spectrum.addColorStop(0.6, "#82b9ff");
  spectrum.addColorStop(1, lilac);
  ctx.save();
  ctx.translate(1240, 364);
  ctx.strokeStyle = spectrum;
  ctx.lineWidth = 1.7;
  // Each vault gets a distinct rosette, seeded only with its public address.
  const twist = r.frame.charCodeAt(5) % 11;
  for (let i = 0; i < 106; i++) {
    ctx.rotate(Math.PI / 53);
    ctx.beginPath();
    ctx.ellipse(
      0,
      0,
      236 + 18 * Math.sin(((i * Math.PI) / 53) * 5),
      125 + twist,
      0,
      0,
      2 * Math.PI,
    );
    ctx.stroke();
  }
  ctx.restore();
  ctx.strokeStyle = mint;
  ctx.lineWidth = 14;
  ctx.lineJoin = "round";
  ctx.beginPath();
  ctx.moveTo(1181, 364);
  ctx.lineTo(1224, 406);
  ctx.lineTo(1302, 321);
  ctx.stroke();
  text("Q-Day Continuity", 80, 104, 43);
  text(
    "PUBLIC RECOVERY CHALLENGE    /    SOLANA DEVNET",
    80,
    192,
    26,
    mint,
    true,
  );
  text("Recovery verified", 74, 320, 92);
  text("OWNER SIGNATURES", 80, 410, 21, gray, true);
  text("PAYOUT", 404, 410, 21, gray, true);
  text("CLAIM SLOT", 782, 410, 21, gray, true);
  text("0", 78, 506, 86, mint);
  text(sol + " SOL", 404, 500, 58, white, false, 340);
  text(String(r.claimSlot), 782, 492, 31, lilac, true);
  text(
    "Same token account   /   " + r.rawAmount + " raw units",
    80,
    594,
    29,
    gray,
    true,
    900,
  );
  ctx.fillStyle = "#39435b";
  ctx.fillRect(80, 666, 1440, 2);
  text(
    "CLAIM SIGNATURE   /   VERIFY ON SOLANA EXPLORER",
    80,
    732,
    23,
    mint,
    true,
  );
  text(r.claim, 80, 785, 26, white, true, 1435);
  text(
    "0xfreeai.github.io/q-day-continuity/#challenge",
    80,
    853,
    24,
    gray,
    true,
  );
  text("TEST FUNDS ONLY", 1298, 853, 24, lilac, true);
}
