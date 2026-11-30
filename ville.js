// La ville du carnet — V.0.8
// Vue « ville » du carnet d'entraînement, en LECTURE SEULE : un quartier par club, des bâtiments qui s'allument
// quand il y a quelque chose à faire. Un clic montre les données du carnet ici même (fiches, séances, concours, matériel).
// Règles : aucun classement entre archers (ordre alphabétique, toutes les maisons ont la même taille),
// aucune statistique de présence, rien n'est écrit dans la base.
(() => {
  "use strict";
  const VERSION = "0.8";
  const CARNET_URL = "../carnet-entraineur/";
  const CFG = window.CARNET_CONFIG || {};
  const $ = (s) => document.querySelector(s);
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const fullName = (a) => `${a.prenom || ""} ${a.nom || ""}`.trim() || "Sans nom";
  const byName = (a, b) => (a.nom || "").localeCompare(b.nom || "", "fr") || (a.prenom || "").localeCompare(b.prenom || "", "fr");
  const todayISO = () => { const d = new Date(); return new Date(d.getTime() - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10); };
  const addDays = (iso, n) => { const d = new Date(iso + "T12:00:00"); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10); };
  const fmtDate = (iso) => (iso ? new Date(iso + "T12:00:00").toLocaleDateString("fr-FR", { weekday: "short", day: "numeric", month: "short" }) : "");
  const ls = { get(k, d) { try { const v = localStorage.getItem("ville:" + k); return v ? JSON.parse(v) : d; } catch (e) { return d; } }, set(k, v) { try { localStorage.setItem("ville:" + k, JSON.stringify(v)); } catch (e) { /* plein ou bloqué */ } } };

  // ---------------------------------------------------------------- Données
  const COLS = ["clubs", "archers", "seances", "concours", "materiel", "inscriptions", "rgpd", "retours", "parametres", "documents", "dossiers", "fiches"];
  let sb = null, D = null;

  async function charger() {
    const s = (await sb.auth.getSession()).data?.session;
    if (!s) throw Object.assign(new Error("connexion"), { code: "connexion" });
    let enc = null; try { enc = JSON.parse(localStorage.getItem("carnet:enc") || "null"); } catch (e) {}
    const owner = enc?.owner || s.user.id;
    const docs = [];
    for (let from = 0; ; from += 1000) {
      const r = await sb.from("docs").select("col,id,data").eq("owner", owner).in("col", COLS).range(from, from + 999);
      if (r.error) throw r.error; docs.push(...r.data); if (r.data.length < 1000) break;
    }
    // lignes de carnet des 12 derniers mois (seulement les champs utiles à la ville)
    const ent = [], depuis = addDays(todayISO(), -365);
    for (let from = 0; ; from += 1000) {
      const r = await sb.from("docs").select("id,data->archerId,data->date,data->note,data->commentaire,data->saisiParArcher,data->createdAt,data->majArcher,data->paille,data->visuel,data->blason,data->compte,data->compet,data->autre,data->auto,data->scoreCompte,data->scoreCompet").eq("owner", owner).eq("col", "carnetEntrees").gte("data->>date", depuis).range(from, from + 999);
      if (r.error) { console.warn(r.error); break; } ent.push(...r.data); if (r.data.length < 1000) break;
    }
    const d = { enc: !!enc };
    COLS.forEach((c) => (d[c] = []));
    docs.forEach((x) => d[x.col].push({ id: x.id, ...x.data }));
    const VOLK = ["paille", "visuel", "blason", "compte", "compet", "autre"];
    const nb = (v) => (v === "" || v == null || isNaN(Number(v)) ? null : Number(v));
    d.entrees = ent.map((e) => { const v = {}; VOLK.forEach((k) => (v[k] = (Number(e[k]) || 0) + (Number(e.auto?.[k]) || 0)));
      return { archerId: e.archerId, date: e.date || "", note: nb(e.note), com: e.commentaire || "", parArcher: e.saisiParArcher === true, t: Number(e.majArcher || e.createdAt || 0),
        v, vol: VOLK.reduce((t, k) => t + v[k], 0), sCompte: nb(e.scoreCompte) ?? nb(e.auto?.scoreCompte), sCompet: nb(e.scoreCompet) ?? nb(e.auto?.scoreCompet) }; });
    d.charge = Date.now();
    ls.set("cache", d);
    return d;
  }

  // Ce qui allume chaque bâtiment
  function calcul(d) {
    const today = todayISO(), dans7 = addDays(today, 7), dans21 = addDays(today, 21);
    const prm = d.parametres.find((x) => x.id === "general") || {};
    let vu = {}; try { vu = JSON.parse(prm.vuSeancesJson || "{}") || {}; } catch (e) {}
    const depart = (aid) => vu[aid] || vu._debut || Date.now() - 14 * 864e5;
    const actifs = d.archers.filter((a) => a.actif !== false && !a.archive);
    const nouvL = (aid) => d.entrees.filter((e) => e.archerId === aid && e.parArcher && e.t > depart(aid));
    const demandes = (a) => Object.entries(a.espace?.demandes || {}).filter(([k, v]) => v?.statut === "attente" && a.espace?.[k] !== true).map(([k]) => k);
    const clubs = d.clubs.slice().sort((a, b) => (a.nom || "").localeCompare(b.nom || "", "fr")).map((c) => {
      const archers = actifs.filter((a) => (a.clubIds || []).includes(c.id)).sort(byName).map((a) => { const nl = nouvL(a.id); return { a, nouv: nl.length, nouvL: nl, demandes: demandes(a) }; });
      const inscriptions = d.inscriptions.filter((i) => i.clubId === c.id && (i.statut || "nouveau") === "nouveau").sort((x, y) => (y.createdAt || 0) - (x.createdAt || 0));
      const mat = d.materiel.filter((m) => m.clubId === c.id);
      const aReparer = mat.filter((m) => ["reparer", "hs"].includes(m.etat));
      const seances = d.seances.filter((s) => s.clubId === c.id && s.date >= today).sort((x, y) => (x.date + (x.heure || "")).localeCompare(y.date + (y.heure || "")));
      const seancesPassees = d.seances.filter((s) => s.clubId === c.id && s.date < today).sort((x, y) => (y.date || "").localeCompare(x.date || "")).slice(0, 6);
      const ids = new Set(archers.map((x) => x.a.id));
      const duClub = (co) => (co.clubIds || []).includes(c.id) || Object.keys(co.resultats || {}).some((id) => ids.has(id));
      const concours = d.concours.filter((co) => (co.dateFin || co.date) >= today && duClub(co)).sort((x, y) => (x.date || "").localeCompare(y.date || ""));
      const concoursPasses = d.concours.filter((co) => (co.dateFin || co.date) < today && duClub(co)).sort((x, y) => (y.date || "").localeCompare(x.date || "")).slice(0, 6);
      return {
        c, archers, inscriptions, mat, aReparer, seances, seancesPassees, concours, concoursPasses,
        alerte: {
          inscriptions: inscriptions.length ? { n: inscriptions.length, niv: "amber" } : null,
          seances: seances.some((s) => s.date <= dans7) ? { n: seances.filter((s) => s.date <= dans7).length, niv: "cyan" } : null,
          concours: concours.some((co) => co.date <= dans21) ? { n: concours.filter((co) => co.date <= dans21).length, niv: "cyan" } : null,
          materiel: aReparer.length ? { n: aReparer.length, niv: "red" } : null,
          archers: (() => { const n = archers.reduce((t, x) => t + x.nouv + x.demandes.length, 0); return n ? { n, niv: "amber" } : null; })(),
        },
      };
    });
    const rgpd = d.rgpd.filter((x) => x.statut === "nouveau").map((x) => ({ x, a: d.archers.find((a) => a.id === x.archerId) }));
    const retours = d.retours.filter((r) => (r.statut || "nouveau") === "nouveau" && d.archers.some((a) => a.id === r.archerId));
    const partenaires = d.retours.length > 0 || d.archers.some((a) => a.espace?.badges?.testeur === true || a.espace?.badges?.partenaire === true);
    return { clubs, rgpd, retours, partenaires, prm, archersTous: d.archers, d };
  }

  // ---------------------------------------------------------------- Dessin isométrique
  const TW = 56, TH = 28;
  const iso = (i, j, h = 0) => [(i - j) * TW / 2, (i + j) * TH / 2 - h];
  const pts = (a) => a.map((p) => p[0].toFixed(1) + "," + p[1].toFixed(1)).join(" ");
  const NIV = { red: "#EF4444", amber: "#F59E0B", cyan: "#38BDF8" };
  const shade = (hex, f) => { const n = parseInt(hex.slice(1), 16); const c = [n >> 16, (n >> 8) & 255, n & 255].map((v) => Math.max(0, Math.min(255, Math.round(v * f)))); return "#" + c.map((v) => v.toString(16).padStart(2, "0")).join(""); };
  const hexOk = (c) => (/^#[0-9a-f]{6}$/i.test(c || "") ? c : null);

  function sol(i, j, w, d, fill, stroke, extra = "") {
    return `<polygon points="${pts([iso(i, j), iso(i + w, j), iso(i + w, j + d), iso(i, j + d)])}" fill="${fill}" ${stroke ? `stroke="${stroke}" stroke-width="2"` : ""} ${extra}/>`;
  }

  // boîte : faces gauche / droite / dessus, fenêtres allumées ou non
  function boite(i, j, w, d, h, col, { allume = null, fen = 3, etages = 1 } = {}) {
    const A = (h0) => iso(i, j, h0), B = (h0) => iso(i + w, j, h0), C = (h0) => iso(i + w, j + d, h0), Dd = (h0) => iso(i, j + d, h0);
    let s = `<polygon points="${pts([Dd(0), C(0), C(h), Dd(h)])}" fill="${shade(col, .72)}"/>`;
    s += `<polygon points="${pts([C(0), B(0), B(h), C(h)])}" fill="${shade(col, .55)}"/>`;
    s += `<polygon class="top" points="${pts([A(h), B(h), C(h), Dd(h)])}" fill="${shade(col, 1.08)}"/>`;
    const lum = allume ? NIV[allume] : "#2b3a66";
    const face = (P, Q, n) => {
      let o = ""; for (let e = 0; e < etages; e++) {
        const h1 = h * (0.22 + e * (0.62 / etages)), h2 = h1 + h * (0.34 / etages);
        for (let k = 0; k < n; k++) {
          const t1 = (k + 0.3) / n, t2 = (k + 0.7) / n;
          const p = (t, hh) => { const a = P(hh), b = Q(hh); return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]; };
          o += `<polygon class="${allume ? "fenetre-on" : ""}" points="${pts([p(t1, h1), p(t2, h1), p(t2, h2), p(t1, h2)])}" fill="${lum}" opacity="${allume ? 1 : .75}"/>`;
        }
      }
      return o;
    };
    s += face(Dd, C, Math.max(1, Math.round(w * fen / 2))) + face(C, B, Math.max(1, Math.round(d * fen / 2)));
    return s;
  }
  function toit(i, j, w, d, h, hr, col) { // toit en pyramide
    const top = iso(i + w / 2, j + d / 2, h + hr), A = iso(i, j, h), B = iso(i + w, j, h), C = iso(i + w, j + d, h), Dd = iso(i, j + d, h);
    return `<polygon points="${pts([Dd, C, top])}" fill="${shade(col, .8)}"/><polygon points="${pts([C, B, top])}" fill="${shade(col, .62)}"/>`;
  }
  function halo(i, j, w, d, niv) {
    const [cx, cy] = iso(i + w / 2, j + d / 2);
    return `<ellipse class="halo" cx="${cx}" cy="${cy}" rx="${(w + d) * TW / 3.2}" ry="${(w + d) * TH / 3.2}" fill="${NIV[niv]}" opacity=".5" filter="url(#flou)"/>`;
  }
  function pastille(i, j, w, d, h, al) {
    const [x, y] = iso(i + w / 2, j + d / 2, h + 26);
    return `<g class="pastille"><line x1="${x}" y1="${y + 10}" x2="${x}" y2="${y + 22}" stroke="${NIV[al.niv]}" stroke-width="2"/><circle cx="${x}" cy="${y}" r="11" fill="${NIV[al.niv]}" stroke="#0B1020" stroke-width="2"/><text x="${x}" y="${y + 4}" text-anchor="middle">${al.n > 99 ? "99+" : al.n}</text></g>`;
  }
  function etiquette(i, j, w, d, h, txt) {
    const [x, y] = iso(i + w, j + d / 2, 0);
    return `<text class="lab" x="${x - 4}" y="${y + 16}" text-anchor="middle">${esc(txt)}</text>`;
  }

  // Un bâtiment cliquable
  function batiment(o) {
    const { i, j, w, d, h, col, al, label, cle, deco = "", toitH = 0, aria } = o;
    let s = `<g class="bat" tabindex="0" role="button" data-bat="${esc(cle)}" aria-label="${esc(aria || label)}${al ? ` : ${al.n} à voir` : ""}"><title>${esc(aria || label)}${al ? ` · ${al.n} à voir` : ""}</title>`;
    if (al) s += halo(i, j, w, d, al.niv);
    s += boite(i, j, w, d, h, col, { allume: al?.niv, fen: o.fen ?? 3, etages: o.etages ?? 1 });
    if (toitH) s += toit(i, j, w, d, h, toitH, o.toitCol || "#7c2d12");
    s += deco;
    if (al) s += pastille(i, j, w, d, h + toitH, al);
    if (label) ETIQ.push(etiquette(i, j, w, d, h, label));
    return s + "</g>";
  }

  // ---------------------------------------------------------------- Plan de la ville
  const BLOC = 11, RUE = 2;
  let VUE = null, MODELE = null, ETIQ = [];

  // Une seule ville à l'écran : la capitale OU un club. La gare permet d'aller de l'une à l'autre.
  let SCENE = ls.get("scene", "capitale");
  // Vue archer : l'entraîneur voit la ville comme la verrait un archer (seulement ce qui le concerne)
  let VA = null; // { aid, retour }
  const vaArcher = () => (VA && MODELE ? MODELE.archersTous.find((a) => a.id === VA.aid) : null);
  const sceneClub = (m) => (SCENE !== "capitale" ? m.clubs.find((x) => x.c.id === SCENE) : null);
  function plan(m) {
    const items = []; ETIQ = [];
    let fond = "", textes = "";
    if (VA) { const a = vaArcher(); if (!a) VA = null; else if (!(a.clubIds || []).includes(SCENE)) SCENE = (a.clubIds || []).find((c) => m.clubs.some((x) => x.c.id === c)) || SCENE; }
    const q = sceneClub(m); if (!q) SCENE = "capitale";
    const P = q ? profClub(q) : BLOC, L = BLOC + 4.2; // largeur avec la voie ferrée
    fond += sol(-RUE, -RUE, L + RUE * 2, P + RUE * 2, "#161f3d"); // les rues
    for (let k = -RUE; k <= L + RUE; k += 3) [iso(k, -1), iso(k, P + 1)].forEach(([x, y]) => (fond += `<circle cx="${x}" cy="${y}" r="1.8" fill="#FDE68A" opacity=".55"/>`));
    const r = q ? blocClub(0, 0, q, P) : blocCentre(0, 0, m);
    fond += r.fond; items.push(...r.items); textes += r.texte;
    const g = gare(BLOC + 0.7, P, q ? hexOk(q.c.couleur) || "#3b82f6" : "#94a3b8"); fond += g.fond; items.push(...g.items);
    items.sort((a, b) => a[0] - b[0]);
    const all = [iso(-RUE, -RUE), iso(L + RUE, -RUE), iso(L + RUE, P + RUE), iso(-RUE, P + RUE)];
    const xs = all.map((p) => p[0]), ys = all.map((p) => p[1]);
    return { svg: fond + items.map((x) => x[1]).join("") + ETIQ.join("") + textes + train(), box: { x: Math.min(...xs) - 200, y: Math.min(...ys) - 110, w: Math.max(...xs) - Math.min(...xs) + 230, h: Math.max(...ys) - Math.min(...ys) + 140 } };
  }
  // la gare et sa voie ferrée, sur le côté de la ville
  const VOIE = () => BLOC + 3.4;
  function gare(i, P, col) {
    const v = VOIE(); let fond = "";
    fond += sol(v - 0.55, -RUE - 30, 1.1, P + RUE * 2 + 60, "#2a2f45"); // ballast qui part au loin
    const [a1, a2] = [iso(v - 0.3, -RUE - 30), iso(v - 0.3, P + RUE + 30)], [b1, b2] = [iso(v + 0.3, -RUE - 30), iso(v + 0.3, P + RUE + 30)];
    for (let j = -RUE - 30; j < P + RUE + 30; j += 0.5) { const [p, q2] = [iso(v - 0.42, j), iso(v + 0.42, j)]; fond += `<line x1="${p[0]}" y1="${p[1]}" x2="${q2[0]}" y2="${q2[1]}" stroke="#4b5563" stroke-width="2"/>`; }
    fond += `<line x1="${a1[0]}" y1="${a1[1]}" x2="${a2[0]}" y2="${a2[1]}" stroke="#cbd5e1" stroke-width="1.6"/><line x1="${b1[0]}" y1="${b1[1]}" x2="${b2[0]}" y2="${b2[1]}" stroke="#cbd5e1" stroke-width="1.6"/>`;
    const j0 = P / 2 - 2;
    fond += sol(i + 1.4, j0 - 0.5, 1.2, 5, "#475569"); // quai
    const items = [[prof(i, j0, 1.6, 4), batiment({ i, j: j0, w: 1.6, d: 4, h: 24, col: "#78350f", al: null, label: "🚉 Gare", cle: "gare", toitH: 10, toitCol: col, fen: 2, aria: "Gare : partir vers la capitale ou un autre club" })]];
    return { fond, items };
  }
  // le train, garé à quai ; il s'anime au départ et à l'arrivée
  // le train : une automotrice régionale (cabine avant, voitures avec fenêtres, bogies, pantographe)
  function voiture(i, j, w, d, h, { tete = false, queue = false } = {}) {
    const C = (t, hh) => iso(i + w, j + d * t, hh), E = (u, hh) => iso(i + w * u, j + d, hh), T = (u, t) => iso(i + w * u, j + d * t, h);
    const caisse = "#eef2f7", bande = "#1d4ed8", bas = "#334155";
    let s = "";
    // bogies et roues (sous la caisse)
    [0.16, 0.84].forEach((t) => { s += `<polygon points="${pts([C(t - 0.1, 0), C(t + 0.1, 0), C(t + 0.1, 3), C(t - 0.1, 3)])}" fill="#111827"/>`; [t - 0.06, t + 0.06].forEach((u) => { const [x, y] = C(u, 1.6); s += `<circle cx="${x}" cy="${y}" r="2.1" fill="#0b0f19" stroke="#6b7280" stroke-width=".8"/>`; }); });
    // flanc (côté long, visible)
    s += `<polygon points="${pts([C(0, 2.5), C(1, 2.5), C(1, h), C(0, h)])}" fill="${shade(caisse, .78)}"/>`;
    s += `<polygon points="${pts([C(0, 2.5), C(1, 2.5), C(1, h * 0.3), C(0, h * 0.3)])}" fill="${bas}"/>`; // jupe
    s += `<polygon points="${pts([C(0, h * 0.3), C(1, h * 0.3), C(1, h * 0.38), C(0, h * 0.38)])}" fill="${bande}"/>`; // bande de couleur
    // fenêtres éclairées
    const n = Math.max(3, Math.round(d * 3.2)), t0 = tete ? 0.08 : 0.08, t1 = tete ? 0.72 : 0.92;
    for (let k = 0; k < n; k++) { const a = t0 + (t1 - t0) * (k + 0.15) / n, b = t0 + (t1 - t0) * (k + 0.85) / n; s += `<polygon points="${pts([C(a, h * 0.5), C(b, h * 0.5), C(b, h * 0.82), C(a, h * 0.82)])}" fill="#fde68a" opacity=".9"/>`; }
    // portes
    [tete ? 0.78 : 0.5].forEach((t) => (s += `<polygon points="${pts([C(t - 0.03, 2.8), C(t + 0.03, 2.8), C(t + 0.03, h * 0.85), C(t - 0.03, h * 0.85)])}" fill="${shade(caisse, .6)}" stroke="#94a3b8" stroke-width=".5"/>`));
    // bout de la voiture (face avant)
    s += `<polygon points="${pts([E(0, 2.5), E(1, 2.5), E(1, h), E(0, h)])}" fill="${tete ? "#dc2626" : shade(caisse, .9)}"/>`;
    if (tete) { // cabine : pare-brise, phares, nez
      s += `<polygon points="${pts([E(0.1, h * 0.55), E(0.9, h * 0.55), E(0.9, h * 0.9), E(0.1, h * 0.9)])}" fill="#0f172a"/>`;
      [0.2, 0.8].forEach((u) => { const [x, y] = E(u, h * 0.28); s += `<circle cx="${x}" cy="${y}" r="1.6" fill="#fffbe6"/><circle cx="${x}" cy="${y}" r="5" fill="#fde68a" opacity=".35"/>`; });
      const [fx, fy] = E(0.5, 0); s += `<ellipse class="halo" cx="${fx - 24}" cy="${fy + 12}" rx="26" ry="10" fill="#fde68a" opacity=".25"/>`;
    }
    // toit arrondi
    s += `<polygon points="${pts([T(0, 0), T(1, 0), T(1, 1), T(0, 1)])}" fill="#cbd5e1"/><polygon points="${pts([T(0.3, 0), T(0.7, 0), T(0.7, 1), T(0.3, 1)])}" fill="#e2e8f0"/>`;
    if (tete) { const [x1, y1] = T(0.5, 0.35), [x2, y2] = T(0.5, 0.6); s += `<polyline points="${x1},${y1} ${(x1 + x2) / 2},${y1 - 9} ${x2},${y2}" fill="none" stroke="#475569" stroke-width="1.4"/>`; } // pantographe
    return s;
  }
  function train() {
    const v = VOIE(), q = MODELE && sceneClub(MODELE), P = q ? profClub(q) : BLOC, j0 = P / 2 + 2.3; // garé juste après la gare, pour laisser voir son nom
    let s = `<g id="train">`;
    [0, 1, 2].forEach((k) => { s += voiture(v - 0.38, j0 + k * 1.62, 0.76, 1.55, 15, { tete: k === 2 }); }); // la tête est devant (sens de la marche)
    return s + "</g>";
  }
  const pause = (ms) => new Promise((r) => setTimeout(r, ms));
  function rouler(de, a, dur) { // déplace le train le long de la voie (en cases), de -> a
    const t = $("#train"); if (!t) return Promise.resolve();
    const [dx, dy] = [-TW / 2, TH / 2], t0 = performance.now();
    return new Promise((ok) => { const pas = (n) => { const k = Math.min(1, (n - t0) / dur), e = de < a ? k * k : 1 - (1 - k) * (1 - k), d = de + (a - de) * e;
      t.setAttribute("transform", `translate(${d * dx} ${d * dy})`); if (k < 1) requestAnimationFrame(pas); else ok(); }; requestAnimationFrame(pas); });
  }
  let enRoute = false;
  async function voyager(dest) {
    if (enRoute || !MODELE) return; fermer();
    if (dest === SCENE) { ouvrirTableau(); return; }
    enRoute = true;
    const doux = !matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (doux) await rouler(0, 30, 900);
    SCENE = dest; ls.set("scene", dest); VUE = null; dessiner(); majTitre();
    if (doux) { $("#train")?.setAttribute("transform", `translate(${-30 * TW / 2} ${30 * TH / 2})`); await rouler(-30, 0, 900); }
    enRoute = false;
    if ($("#scene").getBoundingClientRect().width > 900) ouvrirTableau();
  }
  const ouvrirTableau = () => ouvrir(VA ? "archer:" + SCENE + ":" + VA.aid : SCENE === "capitale" ? "capitale" : "club:" + SCENE);
  function majTitre() {
    const q = MODELE && sceneClub(MODELE), e = $("#lieu"); if (e) e.textContent = q ? q.c.nom || "Club sans nom" : "Capitale";
    const sel = $("#destination"); if (!sel || !MODELE) return;
    const nb = (x) => Object.values(x.alerte).filter((y) => y && y.niv !== "cyan").reduce((t, y) => t + y.n, 0);
    if (VA) { const a = vaArcher(); sel.innerHTML = MODELE.clubs.filter((x) => (a?.clubIds || []).includes(x.c.id)).map((x) => `<option value="${esc(x.c.id)}">🚆 ${esc(x.c.nom || "Club")}</option>`).join(""); sel.value = SCENE; return; }
    sel.innerHTML = `<option value="capitale">🏛️ Capitale${MODELE.rgpd.length ? " (" + MODELE.rgpd.length + ")" : ""}</option>` + MODELE.clubs.map((x) => `<option value="${esc(x.c.id)}">🚆 ${esc(x.c.nom || "Club sans nom")}${nb(x) ? " (" + nb(x) + ")" : ""}</option>`).join("");
    sel.value = SCENE;
  }
  function departs(m) {
    const nb = (q) => Object.values(q.alerte).filter((x) => x && x.niv !== "cyan").reduce((t, x) => t + x.n, 0);
    const ligne = (dest, pt, nom, n, rouge) => `<li><button class="ligne" data-part="${esc(dest)}"><span>${pt}<b>${nom}</b>${dest === SCENE ? `<small>tu es ici</small>` : ""}</span>${n ? `<i class="cpt ${rouge ? "niv-red" : ""}">${n}</i>` : ""}<b aria-hidden="true">${dest === SCENE ? "" : "🚆"}</b></button></li>`;
    if (VA) { const a = vaArcher(); return `<ul>${m.clubs.filter((q) => (a?.clubIds || []).includes(q.c.id)).map((q) => ligne(q.c.id, `<span class="pt" style="background:${esc(hexOk(q.c.couleur) || "#3b82f6")}"></span>`, esc(q.c.nom || "Club"), 0)).join("")}</ul>`; }
    return `<ul>${ligne("capitale", "🏛️ ", "Capitale", m.rgpd.length, true)}${m.clubs.map((q) => ligne(q.c.id, `<span class="pt" style="background:${esc(hexOk(q.c.couleur) || "#3b82f6")}"></span>`, esc(q.c.nom || "Club sans nom"), nb(q))).join("")}</ul>`;
  }
  const prof = (i, j, w, d) => i + w + j + d;
  const PAR_RANG = 7, ECART_I = 1.4, ECART_J = 1.9;
  const profClub = (q) => Math.max(BLOC, 7.3 + Math.max(1, Math.ceil(q.archers.length / PAR_RANG)) * ECART_J + 0.4);

  function blocCentre(bi, bj, m) {
    const items = [];
    let fond = `<g data-bat="capitale" data-quartier="capitale">${sol(bi, bj, BLOC, BLOC, "#1d2748", "#4b5a8f")}</g>`;
    fond += sol(bi + 3.5, bj + 3.5, 4, 4, "#22305c"); // place
    const [fx, fy] = iso(bi + 5.5, bj + 5.5); fond += `<ellipse cx="${fx}" cy="${fy}" rx="26" ry="13" fill="#1e3a8a" stroke="#60a5fa" stroke-width="1.5"/><ellipse cx="${fx}" cy="${fy - 3}" rx="8" ry="4" fill="#93c5fd" opacity=".8"/>`;
    const B = (o) => items.push([prof(o.i, o.j, o.w, o.d), batiment(o)]);
    const rg = m.rgpd.length ? { n: m.rgpd.length, niv: "red" } : null;
    B({ i: bi + 1, j: bj + 1, w: 2.5, d: 2.5, h: 74, col: "#475569", al: null, label: "Ton QG", cle: "qg", etages: 4, fen: 2, aria: "Ton QG : paramètres du carnet", deco: antenne(bi + 2.25, bj + 2.25, 74) });
    B({ i: bi + 7.2, j: bj + 1, w: 2.8, d: 2.2, h: 36, col: "#7f1d1d", al: rg, label: "Bureau RGPD", cle: "rgpd", aria: "Bureau RGPD : demandes de suppression de données" });
    B({ i: bi + 1, j: bj + 7.3, w: 3, d: 2.4, h: 30, col: "#3f3a6b", al: null, label: "Bibliothèque", cle: "docs", toitH: 14, toitCol: "#6d28d9", aria: "Bibliothèque : documents et exercices" });
    if (m.partenaires) B({ i: bi + 7.2, j: bj + 7.3, w: 2.6, d: 2.4, h: 28, col: "#365314", al: m.retours.length ? { n: m.retours.length, niv: "amber" } : null, label: "★ Partenaires", cle: "partenaires", aria: "Partenaires : retours des testeurs" });
    const [tx, ty] = iso(bi, bj + BLOC); const texte = `<g class="bat" tabindex="0" role="button" data-bat="capitale" aria-label="Ta capitale : tout voir"><text class="quartier" x="${tx - 8}" y="${ty + 22}" text-anchor="end" style="pointer-events:auto;cursor:pointer">🏛️ Capitale</text></g>`;
    return { fond, items, texte };
  }
  function antenne(i, j, h) { const [x, y] = iso(i, j, h); return `<line x1="${x}" y1="${y}" x2="${x}" y2="${y - 26}" stroke="#94a3b8" stroke-width="2"/><circle class="halo" cx="${x}" cy="${y - 28}" r="3.5" fill="#EF4444"/>`; }

  function blocClub(bi, bj, q, P = BLOC) {
    const items = [], col = hexOk(q.c.couleur) || "#3b82f6";
    let fond = `<g data-bat="quartier:${esc(q.c.id)}" data-quartier="${esc(q.c.id)}">${sol(bi, bj, BLOC, P, shade(col, .28), col)}</g>`;
    fond += sol(bi + 0.3, bj + 6.4, BLOC - 0.6, 0.5, "#2a3560"); // petite rue intérieure
    const B = (o) => items.push([prof(o.i, o.j, o.w, o.d), batiment({ ...o, cle: o.cle + ":" + q.c.id })]);
    const al = VA ? alertesArcher(q) : q.alerte;
    B({ i: bi + 0.8, j: bj + 0.8, w: 2.8, d: 2.2, h: 40, col: "#64748b", al: al.inscriptions, label: "Accueil", cle: "inscriptions", toitH: 12, toitCol: shade(col, .9), aria: VA ? "Accueil du club : documents partagés" : "Accueil du club : inscriptions à valider", deco: drapeau(bi + 2.2, bj + 1.9, 52, col) });
    B({ i: bi + 4.6, j: bj + 0.8, w: 4.2, d: 2.6, h: 14, col: "#14532d", al: al.seances, label: "Pas de tir", cle: "seances", fen: 2, aria: "Pas de tir : séances", deco: cibles(bi + 4.6, bj + 0.8, 4.2, 2.6, 14) });
    B({ i: bi + 0.8, j: bj + 3.6, w: 3, d: 2.4, h: 22, col: "#7c2d12", al: al.concours, label: "Stade", cle: "concours", aria: "Stade : concours", deco: stade(bi + 0.8, bj + 3.6, 3, 2.4, 22) });
    B({ i: bi + 5.4, j: bj + 3.8, w: 2.4, d: 2.0, h: 26, col: "#57534e", al: al.materiel, label: "Atelier", cle: "materiel", aria: "Atelier : matériel", deco: cheminee(bi + 7.1, bj + 4.2, 26, al.materiel?.niv === "red") });
    // quartier des archers : chaque archer a SA maison, toutes identiques, par ordre alphabétique
    q.archers.forEach((x, k) => {
      const i = bi + 0.7 + (k % PAR_RANG) * ECART_I, j = bj + 7.4 + Math.floor(k / PAR_RANG) * ECART_J;
      if (VA && x.a.id !== VA.aid) { // les maisons des autres : visibles, mais fermées et sans nom
        items.push([prof(i, j, 1, 1), `<g aria-hidden="true">${boite(i, j, 1, 1, 13, "#57534e", { fen: 1 })}${toit(i, j, 1, 1, 13, 9, shade(col, .5))}</g>`]); return; }
      if (VA) { items.push([prof(i, j, 1, 1), batiment({ i, j, w: 1, d: 1, h: 13, col: "#fbbf24", al: null, label: "", cle: "archer:" + q.c.id + ":" + x.a.id, toitH: 9, toitCol: shade(col, 1.1), fen: 1, aria: "Ta maison" })]);
        const [lx, ly] = iso(i + 1, j + 1); ETIQ.push(`<text class="lab" x="${lx}" y="${ly + 13}" text-anchor="middle">🏠 ${esc(x.a.prenom || fullName(x.a))}</text>`); return; }
      const alA = x.nouv + x.demandes.length ? { n: x.nouv + x.demandes.length, niv: "amber" } : null;
      items.push([prof(i, j, 1, 1), batiment({ i, j, w: 1, d: 1, h: 13, col: "#a8a29e", al: alA, label: "", cle: "archer:" + q.c.id + ":" + x.a.id, toitH: 9, toitCol: shade(col, .85), fen: 1, aria: "Maison de " + fullName(x.a) })]);
      const [lx, ly] = iso(i + 1, j + 1); ETIQ.push(`<text class="lab nom" x="${lx}" y="${ly + 11}" text-anchor="middle">${esc((x.a.prenom || fullName(x.a)).slice(0, 10))}</text>`);
    });
    if (!q.archers.length) { const [x, y] = iso(bi + 5.5, bj + 8.3); fond += `<text class="lab" x="${x}" y="${y}" text-anchor="middle">Pas encore d'archer</text>`; }
    // panneau du quartier des archers
    const alQ = al.archers; const [px, py] = iso(bi + 0.2, bj + 7.0);
    if (!VA) fond += `<g class="bat" tabindex="0" role="button" data-bat="archers:${esc(q.c.id)}" aria-label="Quartier des archers${alQ ? ` : ${alQ.n} à voir` : ""}"><rect x="${px - 2}" y="${py - 40}" width="4" height="40" fill="#94a3b8"/><rect class="top" x="${px - 75}" y="${py - 58}" width="80" height="22" rx="5" fill="${alQ ? NIV.amber : "#334155"}"/><text x="${px - 35}" y="${py - 43}" text-anchor="middle" style="font:700 11px system-ui;fill:${alQ ? "#111" : "#e2e8f0"}">${alQ ? alQ.n + " · " : ""}Archers ›</text></g>`;
    const [tx, ty] = iso(bi, bj + P); const texte = `<g class="bat" tabindex="0" role="button" data-bat="quartier:${esc(q.c.id)}" aria-label="Zoomer sur ${esc(q.c.nom || "le club")}"><text class="quartier" x="${tx - 8}" y="${ty + 22}" text-anchor="end" style="fill:${shade(col, 1.6)};pointer-events:auto;cursor:pointer">${esc(q.c.nom || "Club")}</text></g>`;
    return { fond, items, texte };
  }
  function alertesArcher(q) {
    const a = vaArcher(), t = todayISO(), d7 = addDays(t, 7);
    const s = q.seances.filter((x) => x.date <= d7).length, c = q.concours.filter((x) => x.resultats && x.resultats[a.id]).length, m = q.mat.filter((x) => x.archerId === a.id).length;
    const docs = docsArcher(a).length;
    return { seances: s ? { n: s, niv: "cyan" } : null, concours: c ? { n: c, niv: "cyan" } : null, materiel: m ? { n: m, niv: "cyan" } : null, inscriptions: docs ? { n: docs, niv: "cyan" } : null, archers: null };
  }
  // documents qu'un archer voit (même règle que son espace : partagé avec lui, ou avec son club à partir de la date choisie)
  const docsArcher = (a) => (MODELE.d.documents || []).filter((x) => (x.partageArchers || []).includes(a.id) || ((x.clubsLe || "") <= todayISO() && (x.partageClubs || []).some((id) => id === "*" || (a.clubIds || []).includes(id)))).filter((x) => !(x.partageExclus || []).includes(a.id));
  function drapeau(i, j, h, col) { const [x, y] = iso(i, j, h); return `<line x1="${x}" y1="${y}" x2="${x}" y2="${y - 24}" stroke="#cbd5e1" stroke-width="1.6"/><polygon points="${x},${y - 24} ${x + 16},${y - 19} ${x},${y - 14}" fill="${col}"/>`; }
  function cibles(i, j, w, d, h) { let s = ""; for (let k = 0; k < 3; k++) { const [x, y] = iso(i + w * (k + .5) / 3, j + d * .5, h); s += `<ellipse cx="${x}" cy="${y}" rx="9" ry="4.5" fill="#fde047"/><ellipse cx="${x}" cy="${y}" rx="6" ry="3" fill="#ef4444"/><ellipse cx="${x}" cy="${y}" rx="3" ry="1.5" fill="#38bdf8"/>`; } return s; }
  function stade(i, j, w, d, h) { const [x, y] = iso(i + w / 2, j + d / 2, h); return `<ellipse cx="${x}" cy="${y}" rx="${w * TW / 3}" ry="${w * TH / 3.2}" fill="#166534" stroke="#fef3c7" stroke-width="1.5"/>`; }
  function cheminee(i, j, h, fume) { const [x, y] = iso(i, j, h); return `<rect x="${x - 4}" y="${y - 16}" width="8" height="16" fill="#44403c"/>${fume ? `<circle class="halo" cx="${x + 2}" cy="${y - 24}" r="6" fill="#fca5a5"/><circle class="halo" cx="${x + 8}" cy="${y - 34}" r="8" fill="#fca5a5" style="animation-delay:.6s"/>` : ""}`; }

  // ---------------------------------------------------------------- Affichage, déplacement, zoom
  function dessiner() {
    const p = plan(MODELE);
    if (!VUE) VUE = vueDepart(p.box);
    const sc = $("#scene");
    let svg = sc.querySelector("svg");
    if (!svg) { svg = document.createElementNS("http://www.w3.org/2000/svg", "svg"); svg.setAttribute("preserveAspectRatio", "xMidYMid meet"); sc.append(svg); }
    svg.innerHTML = `<defs><filter id="flou" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="10"/></filter></defs>` + p.svg;
    svg.dataset.box = JSON.stringify(p.box);
    vue();
  }
  // sur téléphone, on part zoomé sur le centre de la ville (sinon tout est minuscule)
  function vueDepart(box) {
    // la ville entière, dans la partie de l'écran que le panneau ne cache pas
    const r = $("#scene").getBoundingClientRect(), tel = r.width <= 640;
    const zone = tel ? { w: r.width, h: r.height } : r.width > 900 ? { w: r.width - 410, h: r.height } : { w: r.width, h: r.height };
    const bw = tel ? box.w * 0.6 : box.w, bh = box.h, sc = Math.max(bw / zone.w, bh / zone.h);
    const cx = box.x + box.w / 2 + (tel ? 60 : 0), cy = box.y + box.h / 2;
    return { x: cx - (zone.w / 2) * sc, y: cy - (r.height / 2) * sc, w: r.width * sc, h: r.height * sc };
  }
  const vue = () => $("#scene svg")?.setAttribute("viewBox", `${VUE.x} ${VUE.y} ${VUE.w} ${VUE.h}`);
  function zoom(f, cx, cy) {
    const sc = $("#scene").getBoundingClientRect(); const s = Math.max(VUE.w / sc.width, VUE.h / sc.height);
    const ox = VUE.x + (VUE.w - sc.width * s) / 2, oy = VUE.y + (VUE.h - sc.height * s) / 2;
    const px = cx == null ? VUE.x + VUE.w / 2 : ox + (cx - sc.left) * s, py = cy == null ? VUE.y + VUE.h / 2 : oy + (cy - sc.top) * s;
    const box = JSON.parse($("#scene svg").dataset.box), nw = Math.min(box.w * 2, Math.max(260, VUE.w * f)), r = nw / VUE.w;
    VUE = { x: px - (px - VUE.x) * r, y: py - (py - VUE.y) * r, w: VUE.w * r, h: VUE.h * r }; vue();
  }
  function centrer() { VUE = vueDepart(JSON.parse($("#scene svg").dataset.box)); vue(); }
  function interactions() {
    const sc = $("#scene"), ptrs = new Map(); let depl = 0, dist0 = 0;
    sc.addEventListener("wheel", (e) => { e.preventDefault(); zoom(e.deltaY > 0 ? 1.12 : 1 / 1.12, e.clientX, e.clientY); }, { passive: false });
    sc.addEventListener("pointerdown", (e) => { ptrs.set(e.pointerId, [e.clientX, e.clientY]); depl = 0; if (ptrs.size === 2) { const [a, b] = [...ptrs.values()]; dist0 = Math.hypot(a[0] - b[0], a[1] - b[1]); } });
    sc.addEventListener("pointermove", (e) => {
      if (!ptrs.has(e.pointerId)) return;
      const prev = ptrs.get(e.pointerId); ptrs.set(e.pointerId, [e.clientX, e.clientY]);
      if (ptrs.size === 2) { const [a, b] = [...ptrs.values()]; const dd = Math.hypot(a[0] - b[0], a[1] - b[1]); if (dist0) zoom(dist0 / dd, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2); dist0 = dd; depl = 99; return; }
      const dx = e.clientX - prev[0], dy = e.clientY - prev[1]; depl += Math.abs(dx) + Math.abs(dy);
      if (depl > 6) { if (!sc.classList.contains("drag")) { sc.classList.add("drag"); try { sc.setPointerCapture(e.pointerId); } catch (er) {} } const r = sc.getBoundingClientRect(), s = Math.max(VUE.w / r.width, VUE.h / r.height); VUE.x -= dx * s; VUE.y -= dy * s; vue(); }
    });
    const fin = (e) => { ptrs.delete(e.pointerId); if (!ptrs.size) setTimeout(() => sc.classList.remove("drag"), 0); };
    sc.addEventListener("pointerup", fin); sc.addEventListener("pointercancel", fin);
    sc.addEventListener("click", (e) => { if (depl > 6) return; const b = e.target.closest("[data-bat]"); if (b) ouvrir(b.dataset.bat); else fermer(); });
    sc.addEventListener("keydown", (e) => { if ((e.key === "Enter" || e.key === " ") && e.target.closest?.("[data-bat]")) { e.preventDefault(); ouvrir(e.target.closest("[data-bat]").dataset.bat); } });
    const clic = (sel, f) => { const b = $(sel); if (b) b.onclick = f; };
    clic("#z-plus", () => zoom(1 / 1.3)); clic("#z-moins", () => zoom(1.3)); clic("#z-centre", centrer);
    document.addEventListener("keydown", (e) => { if (e.key === "Escape") fermer(); });
  }

  // ---------------------------------------------------------------- Panneau de détail (les données du carnet, dans la ville)
  // On reste dans la ville : chaque ligne ouvre son détail ici même, « ‹ Retour » remonte d'un cran.
  let PILE = [];
  const fermer = () => { $("#panneau").classList.remove("on"); PILE = []; };
  const liste = (l, vide) => (l.length ? `<ul>${l.join("")}</ul>` : `<p class="vide">${vide}</p>`);
  const li = (t, s, voir) => (voir ? `<li><button class="ligne" data-voir="${esc(voir)}"><span>${t}${s ? `<small>${s}</small>` : ""}</span><b aria-hidden="true">›</b></button></li>` : `<li>${t}${s ? `<small>${s}</small>` : ""}</li>`);
  const titre2 = (t) => `<h3 class="t2">${t}</h3>`;
  const fiche = (l) => `<dl class="fiche">${l.filter(([, v]) => v != null && v !== "" && !(Array.isArray(v) && !v.length)).map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(Array.isArray(v) ? v.join(", ") : v)}</dd>`).join("")}</dl>`;
  const pluriel = (n, mot) => `${n} ${mot}${n > 1 ? "s" : ""}`;
  const dLong = (iso) => (iso ? new Date(iso + "T12:00:00").toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long", year: "numeric" }) : "");
  const dTs = (t) => (t ? new Date(t).toLocaleDateString("fr-FR") : "");
  const age = (n) => { if (!n) return ""; const d = new Date(n + "T12:00:00"), t = new Date(); let a = t.getFullYear() - d.getFullYear(); if (t.getMonth() < d.getMonth() || (t.getMonth() === d.getMonth() && t.getDate() < d.getDate())) a--; return a + " ans"; };
  const DISC = { tir: "le tir compté", campagne: "le parcours campagne", run: "le run-archery", flechettes: "les fléchettes", "3d": "le parcours 3D" };
  const ETAT = { ok: "en état", reparer: "à réparer", hs: "hors service" };
  const ligneCarnet = (e) => [e.vol ? pluriel(e.vol, "flèche") : "", e.note != null && e.note !== "" ? `ressenti ${e.note}/10` : "", e.parArcher ? "noté par l'archer" : "noté par toi"].filter(Boolean).join(" · ") + (e.com ? ` — « ${String(e.com).slice(0, 140)} »` : "");
  const matNom = (x) => [x.nom || x.type || "Matériel", x.numero ? "n°" + x.numero : ""].filter(Boolean).join(" ");

  // ---- ce que voit l'archer (vue archer) : seulement ce qui le concerne
  function ouvrirArcher(type, cid, id, q, nom) {
    const m = MODELE, a = vaArcher(); if (!a || !q) return;
    const moi = q.archers.find((y) => y.a.id === a.id) || { a, nouv: 0, nouvL: [], demandes: [] };
    if (type === "inscriptions") { const l = docsArcher(a).sort((u, v) => (u.titre || "").localeCompare(v.titre || "", "fr"));
      return panneau("🏛️ Accueil · " + nom, "Les documents que ton entraîneur partage avec toi", liste(l.map((x) => li(esc(x.titre || x.nom || "Document"), "")), "Aucun document partagé pour l'instant.")); }
    if (type === "seances" || type === "club" || type === "quartier") return panneau("🎯 Pas de tir · " + nom, "Les prochaines séances de ton club", liste(q.seances.slice(0, 10).map((x) => li(esc(fmtDate(x.date)) + (x.heure ? " · " + esc(x.heure) : ""), esc(x.theme || x.titre || x.lieu || ""), "seance:" + cid + ":" + x.id)), "Aucune séance prévue."));
    if (type === "seance") { const x = m.d.seances.find((y) => y.id === id); if (!x) return; return panneau("🎯 " + esc(x.theme || x.titre || "Séance"), esc(dLong(x.date)) + " · " + nom, fiche([["Heure", [x.heure, x.fin].filter(Boolean).join(" – ")], ["Lieu", x.lieu], ["Thème", x.theme]])); }
    if (type === "concours") { const l = m.d.concours.filter((c) => c.resultats && c.resultats[a.id] && typeof c.resultats[a.id] === "object").sort((u, v) => (v.date || "").localeCompare(u.date || ""));
      return panneau("🏟️ Stade · " + nom, "Tes concours", liste(l.map((c) => li(esc(c.nom || c.lieu || "Concours"), esc(fmtDate(c.date) + " · " + resTexte(c.resultats[a.id], (c.dateFin || c.date || "") >= todayISO())))), "Tu n'es inscrit à aucun concours.")); }
    if (type === "co") return ouvrirArcher("concours", cid, id, q, nom);
    if (type === "materiel" || type === "mat") { const l = m.d.materiel.filter((x) => x.archerId === a.id);
      return panneau("🔧 Atelier · " + nom, "Le matériel du club qu'on te prête", liste(l.map((x) => li(esc(matNom(x)), esc([x.puissance ? x.puissance + " lbs" : "", x.taille].filter(Boolean).join(" · ")))), "On ne te prête pas de matériel en ce moment.")); }
    if (type === "archer") { // sa maison : ses chiffres, son carnet, ses concours (jamais « vu par l'entraîneur »)
      const ent = m.d.entrees.filter((e) => e.archerId === a.id).sort((u, v) => (v.date || "").localeCompare(u.date || "") || v.t - u.t);
      const cos = m.d.concours.filter((c) => c.resultats && c.resultats[a.id] && typeof c.resultats[a.id] === "object");
      let h = titre2("📊 Ta saison en chiffres") + statsSaison(ent, cos, a.id);
      h += titre2("Ton carnet") + liste(ent.slice(0, 10).map((e) => li(esc(fmtDate(e.date)), esc(ligneCarnet(e).replace(" · noté par l'archer", "").replace(" · noté par toi", " · noté par ton entraîneur")))), "Rien de noté ces derniers mois.");
      if (moi.demandes.length) h += titre2("Tes demandes") + liste(moi.demandes.map((k) => li("Accès à " + esc(DISC[k] || k), "en attente")), "");
      return panneau("🏠 Ta maison", esc(fullName(a)) + " · " + nom, h);
    }
  }
  function entrerVueArcher(aid) {
    VA = { aid, retour: SCENE }; fermer();
    const a = vaArcher(); if (!a) { VA = null; return; }
    SCENE = (a.clubIds || []).find((c) => MODELE.clubs.some((x) => x.c.id === c)) || SCENE; VUE = null; dessiner(); majTitre(); bandeauVA();
  }
  function quitterVueArcher() { if (!VA) return; SCENE = VA.retour; VA = null; fermer(); VUE = null; dessiner(); majTitre(); bandeauVA(); }
  function bandeauVA() {
    let b = $("#bandeau-va"); const a = vaArcher();
    if (!a) { b?.remove(); document.body.classList.remove("va"); return; }
    if (!b) { b = document.createElement("div"); b.id = "bandeau-va"; $("#scene").append(b); }
    document.body.classList.add("va");
    b.innerHTML = `<span>👁 Tu vois la ville comme <b>${esc(fullName(a))}</b> : seulement ce qui ${a.sexe === "F" ? "la" : "le"} concerne.</span><button class="btn">Quitter</button>`;
    b.querySelector("button").onclick = quitterVueArcher;
  }

  // ---- résultats de concours (comme dans le carnet : une ou plusieurs distances, total, place)
  const nbr = (v) => (v === "" || v == null || isNaN(Number(v)) ? null : Number(v));
  const series = (r) => (Array.isArray(r.series) && r.series.length ? r.series : [{ distance: r.distance ?? "", blason: r.blason ?? "", nbFleches: r.nbFleches ?? "", score: r.score ?? "" }]);
  const resultat = (r) => { r = r || {}; const se = series(r), sc = se.map((x) => nbr(x.score)); return { total: sc.some((v) => v != null) ? sc.reduce((t, v) => t + (v || 0), 0) : null, se, place: r.place, cat: r.categorie || r.cat, arc: r.arc }; };
  const resTexte = (r, futur) => { const x = resultat(r);
    if (x.total == null) return futur ? "inscrit" : "pas de score saisi";
    const det = x.se.length > 1 ? " (" + x.se.map((y) => [y.distance ? y.distance + (/m$/.test(String(y.distance)) ? "" : " m") : "", nbr(y.score) != null ? y.score : "—"].filter(Boolean).join(" : ")).join(" + ") + ")" : x.se[0].distance ? ` à ${x.se[0].distance}${/m$/.test(String(x.se[0].distance)) ? "" : " m"}` : "";
    return `${x.total} pts${det}${x.place ? ` · ${x.place}${/^\d+$/.test(String(x.place)) ? (String(x.place) === "1" ? "er" : "e") : ""} place` : ""}${x.cat ? " · " + x.cat : ""}${x.arc ? " · " + x.arc : ""}`; };
  // ---- chiffres de la saison d'un archer (comme l'onglet Récap du carnet ; jamais comparé aux autres)
  const VOLL = [["paille", "Paille"], ["visuel", "Visuel"], ["blason", "Blason"], ["compte", "Tir compté"], ["compet", "Compét."], ["autre", "Autre"]];
  const MOIS = [9, 10, 11, 12, 1, 2, 3, 4, 5, 6, 7, 8], MOIS_C = ["", "janv.", "févr.", "mars", "avr.", "mai", "juin", "juil.", "août", "sept.", "oct.", "nov.", "déc."];
  const debutSaison = () => { const t = new Date(); const y = t.getMonth() + 1 >= 9 ? t.getFullYear() : t.getFullYear() - 1; return `${y}-09-01`; };
  function statsSaison(ent, cos, aid) {
    const l = ent.filter((e) => e.date >= debutSaison()), st = { n: l.length, total: 0, notes: [], bestCompte: null, bestCompet: null };
    VOLL.forEach(([k]) => (st[k] = 0));
    l.forEach((e) => { VOLL.forEach(([k]) => (st[k] += e.v?.[k] || 0)); st.total += e.vol; if (e.note != null) st.notes.push(e.note);
      if (e.sCompte != null && (st.bestCompte == null || e.sCompte > st.bestCompte)) st.bestCompte = e.sCompte;
      if (e.sCompet != null && (st.bestCompet == null || e.sCompet > st.bestCompet)) st.bestCompet = e.sCompet; });
    const moy = st.notes.length ? Math.round(st.notes.reduce((t, v) => t + v, 0) / st.notes.length * 10) / 10 : null;
    const f = (v) => (v == null ? "—" : String(v).replace(".", ","));
    let h = `<div class="chiffres"><div><b>${st.total}</b><span>flèches</span></div><div><b>${st.n}</b><span>séances notées</span></div><div><b>${f(moy)}</b><span>ressenti moyen /10</span></div><div><b>${f(st.bestCompte)}</b><span>meilleur tir compté</span></div><div><b>${f(st.bestCompet)}</b><span>meilleur score compét.</span></div></div>`;
    // flèches par mois (barres)
    const parMois = MOIS.map((m) => l.filter((e) => Number(e.date.slice(5, 7)) === m).reduce((t, e) => t + e.vol, 0)), mx = Math.max(1, ...parMois);
    if (st.total) {
      h += `<p class="legende-c">Flèches par mois</p><div class="mois" role="img" aria-label="Flèches par mois">${MOIS.map((m, k) => `<div title="${MOIS_C[m]} : ${parMois[k]} flèches"><span style="height:${Math.round(parMois[k] / mx * 100)}%"></span><small>${MOIS_C[m].slice(0, 3)}</small></div>`).join("")}</div>`;
      h += `<div class="hbars">${VOLL.filter(([k]) => st[k]).map(([k, lib]) => `<div><span>${lib}</span><i><b style="width:${Math.round(st[k] / Math.max(...VOLL.map(([x]) => st[x])) * 100)}%"></b></i><em>${st[k]}</em></div>`).join("")}</div>`;
    }
    // ses scores en concours au fil du temps (sa propre courbe)
    const pts = cos.slice().sort((u, v) => (u.date || "").localeCompare(v.date || "")).map((c) => ({ c, t: resultat(c.resultats[aid]).total })).filter((x) => x.t != null);
    if (pts.length >= 2) {
      const W = 300, H = 90, mn = Math.min(...pts.map((x) => x.t)), mxs = Math.max(...pts.map((x) => x.t)), sx = (k) => 12 + k * (W - 24) / (pts.length - 1), sy = (v) => H - 14 - (mxs === mn ? .5 : (v - mn) / (mxs - mn)) * (H - 30);
      h += `<p class="legende-c">Ses scores en concours, du plus ancien au plus récent</p><svg class="courbe" viewBox="0 0 ${W} ${H}" role="img" aria-label="Ses scores en concours"><polyline points="${pts.map((x, k) => sx(k) + "," + sy(x.t)).join(" ")}" fill="none" stroke="#F59E0B" stroke-width="2"/>${pts.map((x, k) => `<circle cx="${sx(k)}" cy="${sy(x.t)}" r="3.5" fill="#F59E0B"><title>${esc((x.c.nom || "Concours") + " · " + x.t + " pts")}</title></circle><text x="${sx(k)}" y="${sy(x.t) - 7}" text-anchor="middle">${x.t}</text>`).join("")}</svg>`;
    }
    return h;
  }

  // chaque section du panneau devient une liste déroulante : la première (souvent « À faire ») reste ouverte
  const OUVERTES = new Set(["À faire", "À faire partout", "🔔 Nouveau depuis ta dernière visite", "🙋 Demandes"]);
  function deroulants(p) {
    const titres = [...p.querySelectorAll(":scope > h3.t2")]; if (titres.length < 2) return;
    titres.forEach((h, k) => {
      const d = document.createElement("details"); d.className = "sec";
      const sum = document.createElement("summary"); h.before(d); sum.append(h); d.append(sum);
      let n = d.nextSibling; while (n && !(n.nodeType === 1 && n.matches("h3.t2"))) { const suiv = n.nextSibling; d.append(n); n = suiv; }
      const nb = d.querySelectorAll(":scope > ul > li").length; if (nb) sum.insertAdjacentHTML("beforeend", `<span class="nb">${nb}</span>`);
      const t = h.textContent.trim(); if (k === 0 || OUVERTES.has(t) || /^Sa saison/.test(t.replace(/^\W+/, ""))) d.open = true;
    });
  }
  function panneau(titre, sous, corps) {
    const p = $("#panneau");
    p.innerHTML = `<div class="ptete">${PILE.length > 1 ? `<button class="btn retour" aria-label="Retour">‹ Retour</button>` : ""}<button class="fermer" aria-label="Fermer">×</button></div><h2 id="p-titre">${titre}</h2><div class="sous">${sous}</div>${corps}`;
    deroulants(p);
    p.classList.add("on"); p.scrollTop = 0;
    p.querySelector(".fermer").onclick = fermer;
    p.querySelector(".retour")?.addEventListener("click", () => { PILE.pop(); const c = PILE.pop(); ouvrir(c); });
    p.querySelectorAll("[data-voir]").forEach((b) => (b.onclick = () => ouvrir(b.dataset.voir, true)));
  }
  // ouvrir(cle) depuis la carte : nouvelle pile ; ouvrir(cle, true) depuis le panneau : on empile
  function ouvrir(cle, empiler) {
    if (!cle) return;
    const [type, cid, id] = cle.split(":"), m = MODELE, q = m.clubs.find((x) => x.c.id === cid), nom = q ? esc(q.c.nom) : "";
    if (type === "quartier") { ouvrirTableau(); return; }
    if (type === "voyage") { voyager(cid); return; }
    if (type === "gare") { PILE = [cle]; panneau("🚉 Gare", "Départs : choisis où aller", departs(m)); $("#panneau").querySelectorAll("[data-part]").forEach((b) => (b.onclick = () => voyager(b.dataset.part))); return; }
    PILE = empiler ? [...PILE, cle] : [cle];
    const archerDe = (aid) => m.archersTous.find((a) => a.id === aid);
    if (VA) return ouvrirArcher(type, cid, id, q, nom);
    if (type === "qg" || type === "capitale") return panneau("🏛️ Ta capitale", "Tout ton carnet en un coup d'œil", capitale(m));
    if (type === "docs") { const docs = (m.d.documents || []).slice().sort((u, v) => (u.titre || "").localeCompare(v.titre || "", "fr")), dos = m.d.dossiers || [];
      const parDos = {}; docs.forEach((x) => (parDos[x.dossierId || ""] ||= []).push(x));
      const fiches = (m.d.fiches || []).slice().sort((u, v) => (u.nom || u.titre || "").localeCompare(v.nom || v.titre || "", "fr"));
      return panneau("📚 Bibliothèque", `${pluriel(docs.length, "document")} · ${pluriel(fiches.length, "fiche")} d'exercices`,
        Object.entries(parDos).sort(([u], [v]) => (!u) - (!v) || (dos.find((x) => x.id === u)?.nom || "").localeCompare(dos.find((x) => x.id === v)?.nom || "", "fr")).map(([did, l]) =>
          titre2(esc(dos.find((x) => x.id === did)?.nom || "Sans dossier")) + liste(l.map((x) => li(esc(x.titre || x.nom || "Document"), esc(partage(x, m)))), "")).join("")
        + (fiches.length ? titre2("Fiches d'exercices") + liste(fiches.map((x) => li(esc(x.nom || x.titre || "Fiche"), esc(x.theme || x.type || ""))), "") : "")
        + (!docs.length && !fiches.length ? `<p class="vide">Aucun document pour l'instant.</p>` : "")); }
    if (type === "club" && q) return panneau(`<span class="pt" style="background:${esc(hexOk(q.c.couleur) || "#3b82f6")}"></span>${nom}`, "Tout le club en un coup d'œil", tableauClub(q, m));
    if (type === "rgpd") return panneau("🔒 Bureau RGPD", m.rgpd.length ? `${pluriel(m.rgpd.length, "demande")} de suppression à traiter sous 30 jours` : "Aucune demande en cours",
      liste(m.rgpd.map(({ x, a }) => li(esc(a ? fullName(a) : "Archer déjà supprimé"), `demandée le ${dTs(x.createdAt)} · à faire avant le ${dTs((x.createdAt || 0) + 30 * 864e5)}${x.message ? " · « " + esc(x.message) + " »" : ""}`)), "Rien à faire.") + (m.rgpd.length ? `<p class="vide">La suppression se fait dans le carnet (Accueil).</p>` : ""));
    if (type === "partenaires") return panneau("★ Partenaires", m.retours.length ? pluriel(m.retours.length, "nouveau retour").replace("nouveaus", "nouveaux") : "Pas de nouveau retour",
      liste(m.retours.map((r) => { const a = archerDe(r.archerId); return li(esc(a ? fullName(a) : ""), esc([r.type, dTs(r.createdAt)].filter(Boolean).join(" · ")) + (r.texte ? `<br>« ${esc(r.texte)} »` : "")); }), "Tout est lu."));
    if (!q) return;
    if (type === "inscriptions") return panneau("🏛️ Accueil · " + nom, q.inscriptions.length ? `${pluriel(q.inscriptions.length, "inscription")} à valider` : "Aucune inscription en attente",
      liste(q.inscriptions.map((i) => li(esc(`${i.prenom || ""} ${i.nom || ""}`.trim()), esc([age(i.naissance), (i.arcs || []).join(", "), "reçue le " + dTs(i.createdAt)].filter(Boolean).join(" · ")), "insc:" + cid + ":" + i.id)), "Rien à valider.") + (q.inscriptions.length ? `<p class="vide">La validation (création de la fiche et du code) se fait dans le carnet.</p>` : ""));
    if (type === "insc") { const i = q.inscriptions.find((x) => x.id === id); if (!i) return; const lic = i.licences || {};
      return panneau("📝 " + esc(`${i.prenom || ""} ${i.nom || ""}`.trim()), "Inscription reçue le " + dTs(i.createdAt) + " · " + nom, fiche([["Naissance", i.naissance ? `${dLong(i.naissance)} (${age(i.naissance)})` : ""], ["Sexe", { F: "Femme", H: "Homme" }[i.sexe]], ["Arc", i.arcs], ["Fédération", i.federations], ["Licence FFTA", lic.FFTA], ["Licence UFOLEP", lic.UFOLEP], ["Téléphone", i.tel], ["Téléphone 2", i.tel2], ["Mail", i.email], ["Objectifs", i.objectifs], ["Message", i.message]])); }
    if (type === "seances") return panneau("🎯 Pas de tir · " + nom, q.seances.length ? pluriel(q.seances.length, "séance") + " à venir" : "Aucune séance prévue",
      liste(q.seances.slice(0, 12).map((x) => li(esc(fmtDate(x.date)) + (x.heure ? " · " + esc(x.heure) : ""), esc(x.theme || x.titre || x.lieu || ""), "seance:" + cid + ":" + x.id)), "Rien de prévu pour l'instant.")
      + (q.seancesPassees.length ? titre2("Dernières séances") + liste(q.seancesPassees.map((x) => li(esc(fmtDate(x.date)), esc(x.theme || x.titre || ""), "seance:" + cid + ":" + x.id)), "") : ""));
    if (type === "seance") { const x = m.d.seances.find((y) => y.id === id); if (!x) return;
      return panneau("🎯 " + esc(x.theme || x.titre || "Séance"), esc(dLong(x.date)) + " · " + nom, fiche([["Heure", [x.heure, x.fin].filter(Boolean).join(" – ")], ["Lieu", x.lieu], ["Thème", x.theme], ["Objectif", x.objectif], ["Notes", x.notes]])); }
    if (type === "concours") return panneau("🏟️ Stade · " + nom, q.concours.length ? pluriel(q.concours.length, "concours") + " à venir" : "Aucun concours à venir",
      liste(q.concours.map((c) => li(esc(c.nom || c.lieu || "Concours"), esc([fmtDate(c.date), c.lieu].filter(Boolean).join(" · ")), "co:" + cid + ":" + c.id)), "Rien de prévu pour l'instant.")
      + (q.concoursPasses.length ? titre2("Derniers concours") + liste(q.concoursPasses.map((c) => li(esc(c.nom || c.lieu || "Concours"), esc(fmtDate(c.date)), "co:" + cid + ":" + c.id)), "") : ""));
    if (type === "co") { const c = m.d.concours.find((y) => y.id === id); if (!c) return;
      const ids = new Set(q.archers.map((x) => x.a.id));
      const l = Object.entries(c.resultats || {}).filter(([aid, r]) => ids.has(aid) && r && typeof r === "object").map(([aid, r]) => [archerDe(aid), r]).filter(([a]) => a).sort((x, y) => byName(x[0], y[0]));
      const futur = (c.dateFin || c.date) >= todayISO();
      return panneau("🏟️ " + esc(c.nom || c.lieu || "Concours"), esc(dLong(c.date)) + (c.dateFin && c.dateFin !== c.date ? " → " + esc(dLong(c.dateFin)) : "") + " · " + nom,
        fiche([["Lieu", c.lieu], ["Type", c.types], ["Fédération", c.federation]]) + titre2(futur ? "Archers du club inscrits (ordre alphabétique)" : "Résultats des archers du club (ordre alphabétique)") + liste(l.map(([a, r]) => li(esc(fullName(a)), esc(resTexte(r, futur)), "archer:" + cid + ":" + a.id)), "Aucun archer du club noté sur ce concours.")); }
    if (type === "materiel") { const prets = q.mat.filter((x) => x.archerId || x.pretA), dispo = q.mat.filter((x) => !(x.archerId || x.pretA) && !["reparer", "hs"].includes(x.etat));
      const L = (l) => l.map((x) => li(esc(matNom(x)), esc([x.puissance ? x.puissance + " lbs" : "", x.taille, x.archerId ? "prêté à " + (archerDe(x.archerId) ? fullName(archerDe(x.archerId)) : "?") : x.pretA ? "prêté à " + x.pretA : "", ETAT[x.etat] && x.etat !== "ok" ? ETAT[x.etat] : ""].filter(Boolean).join(" · ")), "mat:" + cid + ":" + x.id));
      return panneau("🔧 Atelier · " + nom, `${pluriel(q.mat.length, "élément")} · ${q.aReparer.length} à réparer · ${prets.length} prêté${prets.length > 1 ? "s" : ""}`,
        (q.aReparer.length ? titre2("À réparer") + liste(L(q.aReparer), "") : "") + (prets.length ? titre2("Prêtés") + liste(L(prets), "") : "") + titre2("Disponibles") + liste(L(dispo), "Rien de disponible.")); }
    if (type === "mat") { const x = q.mat.find((y) => y.id === id); if (!x) return; const a = x.archerId ? archerDe(x.archerId) : null;
      return panneau("🔧 " + esc(matNom(x)), nom, fiche([["Type", x.type], ["Numéro", x.numero], ["Puissance", x.puissance ? x.puissance + " lbs" : ""], ["Taille", x.taille], ["État", ETAT[x.etat] || x.etat], ["Prêté à", a ? fullName(a) : x.pretA], ["Notes", x.notes || x.remarque]])); }
    if (type === "archers") return panneau("🏘️ Archers · " + nom, `${pluriel(q.archers.length, "archer")}, par ordre alphabétique`,
      liste(q.archers.map((x) => li(esc(fullName(x.a)), quoiDeNeuf(x), "archer:" + cid + ":" + x.a.id)), "Pas encore d'archer dans ce club."));
    if (type === "archer") {
      const x = q.archers.find((y) => y.a.id === id) || { a: archerDe(id), nouv: 0, nouvL: [], demandes: [] }; if (!x.a) return; const a = x.a;
      const ent = m.d.entrees.filter((e) => e.archerId === a.id).sort((u, v) => (v.date || "").localeCompare(u.date || "") || v.t - u.t);
      const nouvIds = new Set(x.nouvL);
      const anciennes = ent.filter((e) => !nouvIds.has(e)).slice(0, 8);
      const cosTous = m.d.concours.filter((c) => c.resultats && c.resultats[a.id] && typeof c.resultats[a.id] === "object").sort((u, v) => (v.date || "").localeCompare(u.date || "")), cos = cosTous.slice(0, 10);
      const mat = m.d.materiel.filter((y) => y.archerId === a.id);
      let h = fiche([["Club", (a.clubIds || []).map((c) => m.d.clubs.find((y) => y.id === c)?.nom).filter(Boolean)], ["Âge", age(a.naissance)], ["Arc", a.arcs], ["Fédération", a.federations], ["Catégorie", a.categorie]]);
      h += titre2("📊 Sa saison en chiffres") + statsSaison(ent, cosTous, a.id);
      if (x.demandes.length) h += titre2("🙋 Demandes") + liste(x.demandes.map((k) => li("Demande l'accès à " + esc(DISC[k] || k), "à accepter dans le carnet")), "");
      if (x.nouvL.length) h += titre2("🔔 Nouveau depuis ta dernière visite") + liste(x.nouvL.slice().sort((u, v) => (v.date || "").localeCompare(u.date || "")).map((e) => li(esc(fmtDate(e.date)), esc(ligneCarnet(e)))), "");
      h += titre2("Son carnet") + liste(anciennes.map((e) => li(esc(fmtDate(e.date)), esc(ligneCarnet(e)))), "Rien de noté ces derniers mois.");
      if (cos.length) h += titre2("Ses concours et résultats") + liste(cos.map((c) => li(esc(c.nom || c.lieu || "Concours"), esc(fmtDate(c.date) + " · " + resTexte(c.resultats[a.id], (c.dateFin || c.date) >= todayISO())), "co:" + cid + ":" + c.id)), "");
      if (mat.length) h += titre2("Matériel prêté") + liste(mat.map((y) => li(esc(matNom(y)), esc([y.puissance ? y.puissance + " lbs" : "", ETAT[y.etat] && y.etat !== "ok" ? ETAT[y.etat] : ""].filter(Boolean).join(" · ")))), "");
      h = `<button class="btn primary va-btn" data-va="${esc(a.id)}">👁 Voir la ville comme ${esc(a.prenom || fullName(a))}</button>` + h;
      panneau("🏠 " + esc(fullName(a)), "La maison de " + esc(a.prenom || fullName(a)), h);
      $("#panneau [data-va]")?.addEventListener("click", (e) => entrerVueArcher(e.currentTarget.dataset.va));
      return;
    }
  }
  const partage = (x, m) => { const c = x.partageClubs || []; if (c.includes("*")) return "partagé avec tous les clubs"; const n = c.map((id) => m.d.clubs.find((y) => y.id === id)?.nom).filter(Boolean); return n.length ? "partagé avec " + n.join(", ") : (x.partageArchers || []).length ? `partagé avec ${pluriel(x.partageArchers.length, "archer")}` : "non partagé"; };
  const tuiles = (l) => `<div class="chiffres">${l.map(([v, lib, voir, niv]) => `<${voir ? `button data-voir="${esc(voir)}"` : "div"} class="${niv ? "niv-" + niv : ""}"><b>${v}</b><span>${lib}</span></${voir ? "button" : "div"}>`).join("")}</div>`;
  const aFaire = (q) => { const l = [];
    if (q.inscriptions.length) l.push(li("📝 " + pluriel(q.inscriptions.length, "inscription") + " à valider", "", "inscriptions:" + q.c.id));
    q.archers.filter((x) => x.nouv).forEach((x) => l.push(li("🔔 " + esc(fullName(x.a)), pluriel(x.nouv, "séance") + " notée" + (x.nouv > 1 ? "s" : "") + " pas encore regardée" + (x.nouv > 1 ? "s" : ""), "archer:" + q.c.id + ":" + x.a.id)));
    q.archers.filter((x) => x.demandes.length).forEach((x) => l.push(li("🙋 " + esc(fullName(x.a)), "demande d'accès", "archer:" + q.c.id + ":" + x.a.id)));
    q.aReparer.forEach((x) => l.push(li("🔧 " + esc(matNom(x)), ETAT[x.etat] || "à réparer", "mat:" + q.c.id + ":" + x.id)));
    return l; };
  function tableauClub(q, m) {
    const cid = q.c.id, deb = debutSaison(), ids = new Set(q.archers.map((x) => x.a.id));
    const flSaison = m.d.entrees.filter((e) => ids.has(e.archerId) && e.date >= deb).reduce((t, e) => t + e.vol, 0);
    const seSaison = m.d.seances.filter((x) => x.clubId === cid && x.date >= deb && x.date < todayISO()).length;
    const prets = q.mat.filter((x) => x.archerId || x.pretA).length, af = aFaire(q);
    let h = tuiles([[q.archers.length, "archers", "archers:" + cid], [q.seances.length, "séances à venir", "seances:" + cid, q.alerte.seances && "cyan"], [q.concours.length, "concours à venir", "concours:" + cid, q.alerte.concours && "cyan"],
      [q.aReparer.length, "à réparer", "materiel:" + cid, q.aReparer.length && "red"], [prets, "prêts en cours", "materiel:" + cid], [q.inscriptions.length, "inscriptions", "inscriptions:" + cid, q.inscriptions.length && "amber"], [seSaison, "séances faites cette saison"], [flSaison, "flèches notées cette saison"]]);
    h += titre2("À faire") + liste(af, "Rien à faire pour ce club. 👍");
    h += titre2("Prochaines séances") + liste(q.seances.slice(0, 4).map((x) => li(esc(fmtDate(x.date)) + (x.heure ? " · " + esc(x.heure) : ""), esc(x.theme || x.titre || x.lieu || ""), "seance:" + cid + ":" + x.id)), "Aucune séance prévue.");
    h += titre2("Concours") + liste([...q.concours.slice(0, 3).map((c) => li(esc(c.nom || c.lieu || "Concours"), esc(fmtDate(c.date) + " · à venir"), "co:" + cid + ":" + c.id)), ...q.concoursPasses.slice(0, 3).map((c) => li(esc(c.nom || c.lieu || "Concours"), esc(fmtDate(c.date) + " · résultats"), "co:" + cid + ":" + c.id))], "Aucun concours.");
    h += titre2("Archers (ordre alphabétique)") + liste(q.archers.map((x) => li(esc(fullName(x.a)), quoiDeNeuf(x) || esc([(x.a.arcs || []).join(", "), age(x.a.naissance)].filter(Boolean).join(" · ")), "archer:" + cid + ":" + x.a.id)), "Pas encore d'archer.");
    return h;
  }
  function capitale(m) {
    const n = m.clubs.reduce((t, x) => t + x.archers.length, 0), insc = m.clubs.reduce((t, x) => t + x.inscriptions.length, 0), rep = m.clubs.reduce((t, x) => t + x.aReparer.length, 0);
    const nouv = m.clubs.reduce((t, x) => t + x.archers.filter((y) => y.nouv || y.demandes.length).length, 0);
    let h = tuiles([[m.clubs.length, "clubs"], [n, "archers"], [nouv, "archers à regarder", null, nouv && "amber"], [insc, "inscriptions", null, insc && "amber"], [rep, "à réparer", null, rep && "red"], [m.rgpd.length, "demandes RGPD", "rgpd", m.rgpd.length && "red"], [(m.d.documents || []).length, "documents", "docs"]].concat(m.partenaires ? [[m.retours.length, "retours partenaires", "partenaires", m.retours.length && "amber"]] : []));
    const toutAFaire = m.clubs.flatMap((q) => aFaire(q).map((x) => x.replace("<span>", `<span><em class="club" style="color:${esc(hexOk(q.c.couleur) || "#93c5fd")}">${esc(q.c.nom)}</em>`)));
    if (m.rgpd.length) toutAFaire.unshift(li("🔒 " + pluriel(m.rgpd.length, "demande") + " de suppression de données", "à traiter sous 30 jours", "rgpd"));
    h += titre2("À faire partout") + liste(toutAFaire, "Rien à faire. 👍");
    h += titre2("Tes clubs") + liste(m.clubs.map((q) => li(`<span class="pt" style="background:${esc(hexOk(q.c.couleur) || "#3b82f6")}"></span>${esc(q.c.nom)}`, [pluriel(q.archers.length, "archer"), q.seances[0] ? "prochaine séance " + fmtDate(q.seances[0].date) : "", q.concours[0] ? "prochain concours " + fmtDate(q.concours[0].date) : ""].filter(Boolean).join(" · "), "voyage:" + q.c.id)), "");
    return h;
  }
  // zoom en douceur sur un quartier
  function allerA(cid) {
    const g = document.querySelector(`[data-quartier="${CSS.escape(cid)}"]`); if (!g) return;
    // on cadre le quartier dans la partie de l'écran que le panneau ne cache pas
    const bb = g.getBBox(), r = $("#scene").getBoundingClientRect(), tel = r.width <= 640, marge = 30;
    const zone = tel ? { x: 0, y: 0, w: r.width, h: r.height * 0.38 } : { x: 0, y: 0, w: Math.max(300, r.width - 410), h: r.height };
    const haut = bb.height + 90; // place pour les toits et les pastilles
    const sc = Math.max((bb.width + marge * 2) / zone.w, (haut + marge * 2) / zone.h);
    const cx = bb.x + bb.width / 2, cy = bb.y + bb.height / 2 - 45;
    animerVers({ x: cx - (zone.x + zone.w / 2) * sc, y: cy - (zone.y + zone.h / 2) * sc, w: r.width * sc, h: r.height * sc });
  }
  function animerVers(cible) {
    const dep = { ...VUE }, t0 = performance.now(), dur = matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 450;
    const pas = (t) => { const k = dur ? Math.min(1, (t - t0) / dur) : 1, e = 1 - Math.pow(1 - k, 3);
      VUE = { x: dep.x + (cible.x - dep.x) * e, y: dep.y + (cible.y - dep.y) * e, w: dep.w + (cible.w - dep.w) * e, h: dep.h + (cible.h - dep.h) * e }; vue(); if (k < 1) requestAnimationFrame(pas); };
    requestAnimationFrame(pas);
  }
  function quoiDeNeuf(x) {
    const t = [];
    if (x.nouv) t.push(`${x.nouv} séance${x.nouv > 1 ? "s" : ""} notée${x.nouv > 1 ? "s" : ""} par l'archer, pas encore regardée${x.nouv > 1 ? "s" : ""}`);
    x.demandes.forEach((k) => t.push("demande l'accès à " + (DISC[k] || k)));
    return t.map(esc).join(" · ");
  }

  // ---------------------------------------------------------------- Démarrage
  function ecran(html) { let e = $(".ecran"); if (!e) { e = document.createElement("div"); e.className = "ecran"; document.body.append(e); } e.innerHTML = `<div class="carte">${html}</div>`; return e; }
  function connexion() {
    return new Promise((ok) => {
      const e = ecran(`<h2>🏙️ La ville du carnet</h2><p>Connecte-toi avec le même compte que ton carnet d'entraînement. La ville ne fait que lire : rien n'est modifié.</p>
        <form><label for="em">Adresse mail</label><input id="em" type="email" autocomplete="username" required><label for="mp">Mot de passe</label><input id="mp" type="password" autocomplete="current-password" required>
        <button class="btn primary">Entrer dans la ville</button><div class="err" role="alert"></div></form>`);
      e.querySelector("form").onsubmit = async (ev) => {
        ev.preventDefault(); const err = e.querySelector(".err"); err.textContent = "";
        const r = await sb.auth.signInWithPassword({ email: e.querySelector("#em").value.trim(), password: e.querySelector("#mp").value });
        if (r.error) { err.textContent = "Adresse ou mot de passe incorrect."; return; }
        e.remove(); ok();
      };
    });
  }
  async function demarrer(force) {
    $("#etat").textContent = "chargement…";
    let d = null;
    try { d = await charger(); }
    catch (e) {
      if (e.code === "connexion") { await connexion(); return demarrer(); }
      d = ls.get("cache", null); if (!d) { ecran(`<h2>📴 Pas de réseau</h2><p>La ville a besoin du réseau la première fois.</p><button class="btn primary" onclick="location.reload()">Réessayer</button>`); return; }
      $("#etat").textContent = "hors connexion · données du " + new Date(d.charge).toLocaleString("fr-FR");
    }
    if (!d.clubs.length) { ecran(`<h2>🏙️ Ville vide</h2><p>La ville est faite pour l'espace entraîneur : ce compte n'a pas de club dans le carnet.</p><button class="btn" onclick="location.href='${CARNET_URL}'">Ouvrir le carnet</button>`); return; }
    MODELE = calcul(d);
    if (!/hors connexion/.test($("#etat").textContent)) $("#etat").textContent = `${MODELE.clubs.length} club${MODELE.clubs.length > 1 ? "s" : ""} · à jour à ${new Date().toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })} · V.${VERSION}`;
    if (force) VUE = null;
    dessiner(); majTitre();
  }
  // si quelque chose casse, on le dit à l'écran au lieu d'une page vide
  let dejaSignale = false;
  function signaler(msg) {
    if (dejaSignale) return; dejaSignale = true; console.error(msg);
    try { ecran(`<h2>⚠️ La ville n'a pas pu s'afficher</h2><p>Recharge la page. Si ça recommence, envoie ce message à Claude :</p><p style="font:12px monospace;color:#FCA5A5;word-break:break-word">${esc(String(msg?.message || msg)).slice(0, 300)}</p><button class="btn primary" onclick="location.reload()">Recharger</button>`); } catch (e) {}
  }
  addEventListener("error", (e) => signaler(e.error || e.message));
  addEventListener("unhandledrejection", (e) => signaler(e.reason));
  window.addEventListener("DOMContentLoaded", () => {
    sb = window.supabase.createClient(CFG.supabaseUrl, CFG.supabaseAnonKey, { auth: { persistSession: true, autoRefreshToken: true } });
    interactions();
    const clic = (sel, f) => { const b = $(sel); if (b) b.onclick = f; };
    clic("#b-maj", () => demarrer()); clic("#b-gare", () => ouvrir("gare")); clic("#b-tableau", () => ouvrirTableau());
    clic("#b-carnet", () => { location.href = CARNET_URL; });
    const sel = $("#destination"); if (sel) sel.onchange = () => { const v = sel.value; sel.blur(); voyager(v); };
    addEventListener("resize", () => MODELE && vue());
    document.addEventListener("visibilitychange", () => { if (!document.hidden && MODELE) demarrer(); });
    demarrer();
    if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});
  });

})();
