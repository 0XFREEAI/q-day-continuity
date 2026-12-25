const section = document.getElementById("recovery-film");
const film = document.getElementById("film");
const play = document.getElementById("play-film");
const error = document.getElementById("film-error");
const seal = document.getElementById("seal");
for (let i = 0; i < 48; i++) {
  const ring = document.createElementNS(seal.namespaceURI, "ellipse");
  ring.setAttribute("rx", 157);
  ring.setAttribute("ry", 88 + 12 * Math.cos((i * Math.PI) / 8));
  ring.setAttribute("transform", "rotate(" + i * 3.75 + ")");
  seal.append(ring);
}
const reveal = new IntersectionObserver(
  ([entry]) => {
    if (entry.isIntersecting) {
      section.classList.add("in-view");
      reveal.disconnect();
    }
  },
  { threshold: 0.18 },
);
reveal.observe(section);

function restore(failed) {
  const focused = document.activeElement === film;
  film.hidden = true;
  play.hidden = false;
  error.hidden = !failed;
  if (focused) play.focus({ preventScroll: true });
}
play.onclick = async () => {
  error.hidden = true;
  play.hidden = true;
  film.hidden = false;
  if (!film.src || film.error)
    film.src = document.getElementById("film-source").href;
  film.focus({ preventScroll: true });
  try {
    await film.play();
  } catch {
    restore(true);
  }
};
film.onerror = () => restore(true);
film.onended = () => restore(false);
document.getElementById("certificate").addEventListener("toggle", (event) => {
  if (event.target.open) film.pause();
});
