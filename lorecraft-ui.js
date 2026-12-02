// Lorecraft : messages intégrés à l'app (remplacent alert, confirm et prompt du navigateur),
// bouton « Annuler » après une action, et tri par glisser-déposer (souris, doigt, clavier).
(function () {
  "use strict";

  // ---------- zone des messages ----------
  function zone() {
    let z = document.getElementById("lc-toasts");
    if (!z) {
      z = document.createElement("div"); z.id = "lc-toasts";
      z.setAttribute("role", "status"); z.setAttribute("aria-live", "polite");
      document.body.appendChild(z);
    }
    return z;
  }

  // toast("Texte", { action: "Annuler", onAction: () => …, duree: 6000, erreur: false })
  function toast(texte, o = {}) {
    const t = document.createElement("div");
    t.className = "lc-toast" + (o.erreur ? " erreur" : "");
    const p = document.createElement("span"); p.textContent = String(texte == null ? "" : texte); t.appendChild(p);
    let fini = false;
    const fermer = () => { if (fini) return; fini = true; t.classList.add("sort"); setTimeout(() => t.remove(), 250); };
    if (o.action && o.onAction) {
      const b = document.createElement("button"); b.type = "button"; b.className = "lc-toast-action"; b.textContent = o.action;
      b.onclick = () => { fermer(); try { o.onAction(); } catch (e) {} };
      t.appendChild(b);
    }
    const x = document.createElement("button"); x.type = "button"; x.className = "lc-toast-x"; x.textContent = "×"; x.setAttribute("aria-label", "Fermer le message");
    x.onclick = fermer; t.appendChild(x);
    zone().appendChild(t);
    const duree = o.duree || (o.action ? 7000 : Math.min(9000, 3500 + String(texte).length * 40));
    let minuteur = setTimeout(fermer, duree);
    t.addEventListener("pointerenter", () => clearTimeout(minuteur));
    t.addEventListener("pointerleave", () => { clearTimeout(minuteur); minuteur = setTimeout(fermer, 2500); });
    return { fermer };
  }

  // ---------- boîte de dialogue ----------
  function boite(texte, o) {
    return new Promise(resolve => {
      const fond = document.createElement("div"); fond.className = "lc-dialogue-fond";
      const d = document.createElement("div"); d.className = "lc-dialogue"; d.setAttribute("role", "dialog"); d.setAttribute("aria-modal", "true");
      if (o.titre) { const h = document.createElement("h2"); h.textContent = o.titre; d.appendChild(h); }
      String(texte || "").split("\n").forEach(l => { const p = document.createElement("p"); p.textContent = l; if (!l.trim()) p.className = "vide"; d.appendChild(p); });
      let champ = null;
      if (o.champ) {
        champ = document.createElement("input"); champ.type = o.type || "text"; champ.value = o.valeur || "";
        if (o.placeholder) champ.placeholder = o.placeholder;
        champ.setAttribute("aria-label", o.titre || texte); d.appendChild(champ);
      }
      const r = document.createElement("div"); r.className = "rangee";
      const non = document.createElement("button"); non.type = "button"; non.className = "btn"; non.textContent = o.non || "Annuler";
      const oui = document.createElement("button"); oui.type = "button"; oui.className = "btn " + (o.danger ? "danger" : "or"); oui.textContent = o.oui || "OK";
      r.append(non, oui); d.appendChild(r); fond.appendChild(d); document.body.appendChild(fond);
      const avant = document.activeElement;
      const finir = v => { fond.remove(); document.removeEventListener("keydown", clavier, true); if (avant && avant.focus) try { avant.focus(); } catch (e) {} resolve(v); };
      const clavier = e => {
        if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); finir(o.champ ? null : false); }
        else if (e.key === "Enter" && (!champ || document.activeElement === champ)) { e.preventDefault(); e.stopPropagation(); finir(o.champ ? champ.value : true); }
      };
      document.addEventListener("keydown", clavier, true);
      non.onclick = () => finir(o.champ ? null : false);
      oui.onclick = () => finir(o.champ ? champ.value : true);
      fond.addEventListener("pointerdown", e => { if (e.target === fond) finir(o.champ ? null : false); });
      setTimeout(() => (champ || oui).focus(), 30);
    });
  }
  const confirmer = (texte, o = {}) => boite(texte, { oui: "Confirmer", ...o });
  const demander = (texte, valeur, o = {}) => boite(texte, { champ: true, valeur, oui: "Valider", ...o });

  // Les anciens alert() deviennent des messages qui ne bloquent pas l'app.
  window.alert = texte => { toast(texte, { erreur: /impossible|refus|erreur|illisible/i.test(String(texte)) }); };

  // ---------- tri par glisser-déposer ----------
  // triable({ racine, items: ".ligne", poignee: ".lc-poignee", conteneurs: ".fiches", fin: () => … })
  // L'élément suit le doigt ou la souris ; « fin » lit le nouvel ordre dans le DOM.
  // Au clavier : flèche haut ou bas sur la poignée.
  function triable(o) {
    const racine = o.racine; if (!racine) return;
    const items = () => [...racine.querySelectorAll(o.items)];
    const conteneurs = () => o.conteneurs ? [...racine.querySelectorAll(o.conteneurs)] : [];
    const defilable = n => { while (n && n !== document.body) { const s = getComputedStyle(n); if (/(auto|scroll)/.test(s.overflowY) && n.scrollHeight > n.clientHeight) return n; n = n.parentElement; } return document.scrollingElement; };
    racine.addEventListener("keydown", e => {
      const p = e.target.closest(o.poignee); if (!p || !racine.contains(p)) return;
      if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return;
      e.preventDefault();
      const it = p.closest(o.items), l = items(), i = l.indexOf(it), j = i + (e.key === "ArrowUp" ? -1 : 1);
      if (j < 0 || j >= l.length) return;
      const cible = l[j];
      if (e.key === "ArrowUp") cible.before(it); else cible.after(it);
      p.focus(); o.fin && o.fin(it);
    });
    racine.addEventListener("pointerdown", e => {
      const p = e.target.closest(o.poignee); if (!p || !racine.contains(p) || e.button > 0) return;
      const it = p.closest(o.items); if (!it) return;
      e.preventDefault();
      try { p.setPointerCapture(e.pointerId); } catch (x) {}
      it.classList.add("lc-glisse"); document.body.classList.add("lc-tri-actif");
      const scr = defilable(it.parentElement);
      let y = e.clientY, bouge = false, auto = null;
      const placer = () => {
        const sous = document.elementFromPoint(e.clientX + 0, y); if (!sous) return;
        const autre = sous.closest(o.items);
        if (autre && autre !== it && racine.contains(autre) && (!o.memeParent || autre.parentElement === it.parentElement)) {
          const r = autre.getBoundingClientRect();
          if (y < r.top + r.height / 2) { if (autre.previousElementSibling !== it) autre.before(it); }
          else if (autre.nextElementSibling !== it) autre.after(it);
          bouge = true; return;
        }
        const c = sous.closest(o.conteneurs || "#lc-rien");
        if (c && racine.contains(c) && !c.contains(it) && !c.querySelector(o.items)) {
          const vide = c.querySelector(".aide"); if (vide) vide.before(it); else c.appendChild(it); bouge = true;
        }
      };
      const deplacer = ev => {
        y = ev.clientY; placer();
        clearInterval(auto); auto = null;
        const h = window.innerHeight, marge = 70;
        if (y < marge || y > h - marge) auto = setInterval(() => { (scr || document.scrollingElement).scrollTop += y < marge ? -14 : 14; placer(); }, 30);
      };
      const lacher = () => {
        clearInterval(auto);
        p.removeEventListener("pointermove", deplacer); p.removeEventListener("pointerup", lacher); p.removeEventListener("pointercancel", lacher);
        it.classList.remove("lc-glisse"); document.body.classList.remove("lc-tri-actif");
        if (bouge && o.fin) o.fin(it);
      };
      p.addEventListener("pointermove", deplacer); p.addEventListener("pointerup", lacher); p.addEventListener("pointercancel", lacher);
      conteneurs();
    });
  }

  window.LC_UI = { toast, confirmer, demander, triable };
})();
