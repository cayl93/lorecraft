// Lorecraft : logo du livre ouvert, animation d'ouverture au lancement et logo de l'en-tête.
(() => {
  const LIVRE = (id) => `
<svg class="lc-livre" viewBox="96 104 320 256" aria-hidden="true" focusable="false">
  <defs>
    <linearGradient id="${id}or" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f6d27a"/><stop offset="1" stop-color="#d79f2e"/></linearGradient>
    <linearGradient id="${id}pg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fbf1d6"/><stop offset="1" stop-color="#ead6a6"/></linearGradient>
    <radialGradient id="${id}lu" cx="50%" cy="100%" r="80%"><stop offset="0" stop-color="#bcd3ff" stop-opacity=".55"/><stop offset="1" stop-color="#bcd3ff" stop-opacity="0"/></radialGradient>
  </defs>
  <path class="lc-lumiere" d="M256 318 L170 120 Q256 90 342 120 Z" fill="url(#${id}lu)"/>
  <g class="lc-moitie gauche">
    <path d="M256 352 C214 328 160 322 110 332 L104 196 C158 184 214 190 256 214 Z" fill="url(#${id}or)"/>
    <path d="M256 334 C216 312 168 306 124 314 L120 200 C164 190 214 196 256 222 Z" fill="url(#${id}pg)"/>
    <g stroke="#c9a85e" stroke-width="5" stroke-linecap="round" fill="none"><path d="M146 226 C176 222 206 226 232 238"/><path d="M146 252 C176 248 206 252 232 264"/><path d="M146 278 C176 274 206 278 232 290"/></g>
  </g>
  <g class="lc-moitie droite">
    <path d="M256 352 C298 328 354 322 402 332 L408 196 C354 184 298 190 256 214 Z" fill="url(#${id}or)"/>
    <path d="M256 334 C296 312 344 306 388 314 L392 200 C348 190 298 196 256 222 Z" fill="url(#${id}pg)"/>
    <g stroke="#c9a85e" stroke-width="5" stroke-linecap="round" fill="none"><path d="M280 238 C306 226 336 222 366 226"/><path d="M280 264 C306 252 336 248 366 252"/><path d="M280 290 C306 278 336 274 366 278"/></g>
  </g>
  <path d="M256 214 L256 352" stroke="#b07f1f" stroke-width="4"/>
  <g class="lc-etoile" transform="translate(256 132)"><circle r="26" fill="#bcd3ff" opacity=".18"/><path d="M0 -24 C3 -6 6 -3 24 0 C6 3 3 6 0 24 C-3 6 -6 3 -24 0 C-6 -3 -3 -6 0 -24 Z" fill="#cfe0ff"/></g>
</svg>`;
  const style = document.createElement("style");
  style.textContent = `
.lc-livre .lc-moitie { transform-box: view-box; transform-origin: 256px 280px; }
.lc-anime .lc-moitie { animation: lc-ouvrir 1s cubic-bezier(.2,.8,.2,1) both; }
.lc-anime .lc-moitie.droite { animation-delay: .05s; }
.lc-anime .lc-lumiere { animation: lc-apparaitre .9s .7s ease-out both; }
.lc-anime .lc-etoile { animation: lc-etoile .8s .85s cubic-bezier(.2,.8,.2,1) both; transform-box: fill-box; transform-origin: center; }
@keyframes lc-ouvrir { from { transform: scaleX(.04); } to { transform: scaleX(1); } }
@keyframes lc-apparaitre { from { opacity: 0; } to { opacity: 1; } }
@keyframes lc-etoile { from { opacity: 0; transform: translate(256px, 160px) scale(.3); } to { opacity: 1; transform: translate(256px, 132px) scale(1); } }
#lc-ouverture { position: fixed; inset: 0; z-index: 9999; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 18px; background: radial-gradient(circle at 50% 42%, #2a3266, #0e1122 60%); transition: opacity .45s ease; }
#lc-ouverture .lc-livre { width: min(46vw, 220px); height: auto; }
#lc-ouverture p { margin: 0; font: 30px/1 var(--display, Georgia, serif); color: #f3e3b5; letter-spacing: .04em; animation: lc-apparaitre .6s .9s ease-out both; }
#lc-ouverture.fin { opacity: 0; pointer-events: none; }
.marque { display: flex; align-items: center; gap: 8px; }
.marque .lc-livre { width: 34px; height: auto; flex: none; }
@media (prefers-reduced-motion: reduce) { .lc-anime .lc-moitie, .lc-anime .lc-lumiere, .lc-anime .lc-etoile, #lc-ouverture p { animation: none !important; } }`;
  document.head.appendChild(style);

  // Animation d'ouverture : une fois par session (au lancement de l'app).
  let deja = false; try { deja = sessionStorage.getItem("lc-ouverture") === "1"; sessionStorage.setItem("lc-ouverture", "1"); } catch (x) {}
  if (!deja && document.body) {
    const o = document.createElement("div"); o.id = "lc-ouverture"; o.className = "lc-anime"; o.setAttribute("role", "presentation");
    o.innerHTML = LIVRE("ou") + "<p>Lorecraft</p>";
    document.body.appendChild(o);
    const fermer = () => { o.classList.add("fin"); setTimeout(() => o.remove(), 500); };
    const reduit = window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches;
    setTimeout(fermer, reduit ? 500 : 1700);
    o.addEventListener("click", fermer);
  }
  // Logo dans l'en-tête (grand écran), ouvert au survol.
  const poser = () => {
    const m = document.querySelector("body > header .marque");
    if (!m || m.querySelector(".lc-livre")) return;
    m.insertAdjacentHTML("afterbegin", LIVRE("en"));
    m.classList.add("lc-anime");
    m.addEventListener("mouseenter", () => { m.classList.remove("lc-anime"); void m.offsetWidth; m.classList.add("lc-anime"); });
  };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", poser); else poser();
})();
