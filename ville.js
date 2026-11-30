// La ville du carnet — V.0.2
// Vue « ville » du carnet d'entraînement, en LECTURE SEULE : un quartier par club, des bâtiments qui s'allument
// quand il y a quelque chose à faire. Un clic montre le détail, puis ouvre le bon écran du carnet pour agir.
// Règles : aucun classement entre archers (ordre alphabétique, toutes les maisons ont la même taille),
// aucune statistique de présence, rien n'est écrit dans la base.
(() => {
  "use strict";
  const VERSION = "0.2";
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
  const COLS = ["clubs", "archers", "seances", "concours", "materiel", "inscriptions", "rgpd", "retours", "parametres"];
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
    // séances notées par les archers (seulement ce qu'il faut pour savoir s'il y a du nouveau)
    const ent = [];
    for (let from = 0; ; from += 1000) {
      const r = await sb.from("docs").select("id,data->archerId,data->createdAt,data->majArcher").eq("owner", owner).eq("col", "carnetEntrees").eq("data->>saisiParArcher", "true").range(from, from + 999);
      if (r.error) { console.warn(r.error); break; } ent.push(...r.data); if (r.data.length < 1000) break;
    }
    const d = { enc: !!enc };
    COLS.forEach((c) => (d[c] = []));
    docs.forEach((x) => d[x.col].push({ id: x.id, ...x.data }));
    d.entrees = ent.map((e) => ({ archerId: e.archerId, t: Number(e.majArcher || e.createdAt || 0) }));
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
    const nouv = (aid) => d.entrees.filter((e) => e.archerId === aid && e.t > depart(aid)).length;
    const demandes = (a) => Object.entries(a.espace?.demandes || {}).filter(([k, v]) => v?.statut === "attente" && a.espace?.[k] !== true).map(([k]) => k);
    const clubs = d.clubs.slice().sort((a, b) => (a.nom || "").localeCompare(b.nom || "", "fr")).map((c) => {
      const archers = actifs.filter((a) => (a.clubIds || []).includes(c.id)).sort(byName).map((a) => ({ a, nouv: nouv(a.id), demandes: demandes(a) }));
      const inscriptions = d.inscriptions.filter((i) => i.clubId === c.id && (i.statut || "nouveau") === "nouveau").sort((x, y) => (y.createdAt || 0) - (x.createdAt || 0));
      const mat = d.materiel.filter((m) => m.clubId === c.id);
      const aReparer = mat.filter((m) => ["reparer", "hs"].includes(m.etat));
      const seances = d.seances.filter((s) => s.clubId === c.id && s.date >= today).sort((x, y) => (x.date + (x.heure || "")).localeCompare(y.date + (y.heure || "")));
      const ids = new Set(archers.map((x) => x.a.id));
      const duClub = (co) => (co.clubIds || []).includes(c.id) || Object.keys(co.resultats || {}).some((id) => ids.has(id));
      const concours = d.concours.filter((co) => (co.dateFin || co.date) >= today && duClub(co)).sort((x, y) => x.date.localeCompare(y.date));
      return {
        c, archers, inscriptions, mat, aReparer, seances, concours,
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
    return { clubs, rgpd, retours, partenaires, prm, archersTous: d.archers };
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

  function plan(m) {
    const n = m.clubs.length + 1, cols = Math.max(1, Math.ceil(Math.sqrt(n)));
    const blocs = [{ type: "centre" }, ...m.clubs.map((q) => ({ type: "club", q }))];
    const items = []; // [profondeur, svg]
    ETIQ = [];
    const pas = BLOC + RUE;
    let fond = "", textes = "";
    // routes : un grand sol sous tout
    const rows = Math.ceil(n / cols);
    fond += sol(-RUE, -RUE, cols * pas + RUE, rows * pas + RUE, "#161f3d");
    // lampadaires le long des rues
    for (let r = 0; r <= rows; r++) for (let k = 0; k <= cols * pas; k += 3) { const [x, y] = iso(k - 1, r * pas - 1); fond += `<circle cx="${x}" cy="${y}" r="1.8" fill="#FDE68A" opacity=".55"/>`; }
    blocs.forEach((b, idx) => {
      const bi = (idx % cols) * pas, bj = Math.floor(idx / cols) * pas;
      if (b.type === "centre") { const r = blocCentre(bi, bj, m); fond += r.fond; items.push(...r.items); textes += r.texte; }
      else { const r = blocClub(bi, bj, b.q); fond += r.fond; items.push(...r.items); textes += r.texte; }
    });
    items.sort((a, b) => a[0] - b[0]);
    const all = [iso(-RUE, -RUE), iso(cols * pas, -RUE), iso(cols * pas, rows * pas), iso(-RUE, rows * pas)];
    const xs = all.map((p) => p[0]), ys = all.map((p) => p[1]);
    return { svg: fond + items.map((x) => x[1]).join("") + ETIQ.join("") + textes, box: { x: Math.min(...xs) - 20, y: Math.min(...ys) - 120, w: Math.max(...xs) - Math.min(...xs) + 40, h: Math.max(...ys) - Math.min(...ys) + 160 } };
  }
  const prof = (i, j, w, d) => i + w + j + d;

  function blocCentre(bi, bj, m) {
    const items = [];
    let fond = sol(bi, bj, BLOC, BLOC, "#1d2748", "#4b5a8f");
    fond += sol(bi + 3.5, bj + 3.5, 4, 4, "#22305c"); // place
    const [fx, fy] = iso(bi + 5.5, bj + 5.5); fond += `<ellipse cx="${fx}" cy="${fy}" rx="26" ry="13" fill="#1e3a8a" stroke="#60a5fa" stroke-width="1.5"/><ellipse cx="${fx}" cy="${fy - 3}" rx="8" ry="4" fill="#93c5fd" opacity=".8"/>`;
    const B = (o) => items.push([prof(o.i, o.j, o.w, o.d), batiment(o)]);
    const rg = m.rgpd.length ? { n: m.rgpd.length, niv: "red" } : null;
    B({ i: bi + 1, j: bj + 1, w: 2.5, d: 2.5, h: 74, col: "#475569", al: null, label: "Ton QG", cle: "qg", etages: 4, fen: 2, aria: "Ton QG : paramètres du carnet", deco: antenne(bi + 2.25, bj + 2.25, 74) });
    B({ i: bi + 7.2, j: bj + 1, w: 2.8, d: 2.2, h: 36, col: "#7f1d1d", al: rg, label: "Bureau RGPD", cle: "rgpd", aria: "Bureau RGPD : demandes de suppression de données" });
    B({ i: bi + 1, j: bj + 7.3, w: 3, d: 2.4, h: 30, col: "#3f3a6b", al: null, label: "Bibliothèque", cle: "docs", toitH: 14, toitCol: "#6d28d9", aria: "Bibliothèque : documents et exercices" });
    if (m.partenaires) B({ i: bi + 7.2, j: bj + 7.3, w: 2.6, d: 2.4, h: 28, col: "#365314", al: m.retours.length ? { n: m.retours.length, niv: "amber" } : null, label: "★ Partenaires", cle: "partenaires", aria: "Partenaires : retours des testeurs" });
    const [tx, ty] = iso(bi, bj + BLOC); const texte = `<text class="quartier" x="${tx + 10}" y="${ty + 34}">Centre-ville</text>`;
    return { fond, items, texte };
  }
  function antenne(i, j, h) { const [x, y] = iso(i, j, h); return `<line x1="${x}" y1="${y}" x2="${x}" y2="${y - 26}" stroke="#94a3b8" stroke-width="2"/><circle class="halo" cx="${x}" cy="${y - 28}" r="3.5" fill="#EF4444"/>`; }

  function blocClub(bi, bj, q) {
    const items = [], col = hexOk(q.c.couleur) || "#3b82f6";
    let fond = `<g data-bat="quartier:${esc(q.c.id)}" data-quartier="${esc(q.c.id)}">${sol(bi, bj, BLOC, BLOC, shade(col, .28), col)}</g>`;
    fond += sol(bi + 0.3, bj + 6.4, BLOC - 0.6, 0.5, "#2a3560"); // petite rue intérieure
    const B = (o) => items.push([prof(o.i, o.j, o.w, o.d), batiment({ ...o, cle: o.cle + ":" + q.c.id })]);
    const al = q.alerte;
    B({ i: bi + 0.8, j: bj + 0.8, w: 2.8, d: 2.2, h: 40, col: "#64748b", al: al.inscriptions, label: "Accueil", cle: "inscriptions", toitH: 12, toitCol: shade(col, .9), aria: "Accueil du club : inscriptions à valider", deco: drapeau(bi + 2.2, bj + 1.9, 52, col) });
    B({ i: bi + 4.6, j: bj + 0.8, w: 4.2, d: 2.6, h: 14, col: "#14532d", al: al.seances, label: "Pas de tir", cle: "seances", fen: 2, aria: "Pas de tir : séances", deco: cibles(bi + 4.6, bj + 0.8, 4.2, 2.6, 14) });
    B({ i: bi + 0.8, j: bj + 3.6, w: 3, d: 2.4, h: 22, col: "#7c2d12", al: al.concours, label: "Stade", cle: "concours", aria: "Stade : concours", deco: stade(bi + 0.8, bj + 3.6, 3, 2.4, 22) });
    B({ i: bi + 5.4, j: bj + 3.8, w: 2.4, d: 2.0, h: 26, col: "#57534e", al: al.materiel, label: "Atelier", cle: "materiel", aria: "Atelier : matériel", deco: cheminee(bi + 7.1, bj + 4.2, 26, !!al.materiel) });
    // quartier des archers : une maison identique par archer, par ordre alphabétique
    const max = 14, l = q.archers.slice(0, q.archers.length > max ? max - 1 : max);
    l.forEach((x, k) => {
      const i = bi + 0.7 + (k % 7) * 1.4, j = bj + 7.3 + Math.floor(k / 7) * 1.7;
      const alA = x.nouv + x.demandes.length ? { n: x.nouv + x.demandes.length, niv: "amber" } : null;
      items.push([prof(i, j, 1, 1), batiment({ i, j, w: 1, d: 1, h: 13, col: "#a8a29e", al: alA, label: "", cle: "archer:" + q.c.id + ":" + x.a.id, toitH: 9, toitCol: shade(col, .85), fen: 1, aria: "Maison de " + fullName(x.a) })]);
    });
    if (q.archers.length > max) {
      const k = max - 1, i = bi + 0.7 + (k % 7) * 1.4, j = bj + 7.3 + Math.floor(k / 7) * 1.7;
      items.push([prof(i, j, 1, 1), batiment({ i, j, w: 1, d: 1, h: 13, col: "#475569", al: null, label: "+" + (q.archers.length - (max - 1)), cle: "archers:" + q.c.id, fen: 1, aria: "Tous les archers du club" })]);
    }
    if (!q.archers.length) { const [x, y] = iso(bi + 5.5, bj + 8.3); fond += `<text class="lab" x="${x}" y="${y}" text-anchor="middle">Pas encore d'archer</text>`; }
    // panneau du quartier des archers
    const alQ = al.archers; const [px, py] = iso(bi + 0.2, bj + 7.0);
    fond += `<g class="bat" tabindex="0" role="button" data-bat="archers:${esc(q.c.id)}" aria-label="Quartier des archers${alQ ? ` : ${alQ.n} à voir` : ""}"><rect x="${px - 2}" y="${py - 40}" width="4" height="40" fill="#94a3b8"/><rect class="top" x="${px - 75}" y="${py - 58}" width="80" height="22" rx="5" fill="${alQ ? NIV.amber : "#334155"}"/><text x="${px - 35}" y="${py - 43}" text-anchor="middle" style="font:700 11px system-ui;fill:${alQ ? "#111" : "#e2e8f0"}">${alQ ? alQ.n + " · " : ""}Archers ›</text></g>`;
    const [tx, ty] = iso(bi, bj + BLOC); const texte = `<g class="bat" tabindex="0" role="button" data-bat="quartier:${esc(q.c.id)}" aria-label="Zoomer sur ${esc(q.c.nom || "le club")}"><text class="quartier" x="${tx + 10}" y="${ty + 34}" style="fill:${shade(col, 1.6)};pointer-events:auto;cursor:pointer">${esc(q.c.nom || "Club")}</text></g>`;
    return { fond, items, texte };
  }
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
    const r = $("#scene").getBoundingClientRect(); if (r.width >= 700) return { ...box };
    const w = Math.min(box.w, 640), h = w * r.height / r.width;
    return { x: box.x + (box.w - w) / 2, y: box.y + Math.max(0, (box.h - h) / 2), w, h };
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
    $("#z-plus").onclick = () => zoom(1 / 1.3); $("#z-moins").onclick = () => zoom(1.3); $("#z-centre").onclick = centrer;
    document.addEventListener("keydown", (e) => { if (e.key === "Escape") fermer(); });
  }

  // ---------------------------------------------------------------- Le carnet ouvert dans la ville
  // Le carnet s'ouvre dans une fenêtre par-dessus la ville (même adresse, même compte) : on y travaille
  // normalement, et en revenant, la ville se met à jour. La ville pilote le carnet en « cliquant » pour toi
  // sur le bon club, le bon onglet puis la bonne fiche (archer, séance, concours, inscription, matériel).
  let carnetPret = null, actionsEnAttente = null;
  function fenetreCarnet() {
    let f = $("#carnet");
    if (f) return f;
    f = document.createElement("section"); f.id = "carnet"; f.setAttribute("aria-label", "Le carnet");
    f.innerHTML = `<div class="cbar"><button class="btn" id="c-retour">← Ville</button><span id="c-titre"></span><span class="grow"></span><a class="btn" id="c-grand" href="${CARNET_URL}" target="_blank" rel="noopener">Ouvrir en grand ↗</a></div><div class="cload">Ouverture du carnet…</div><iframe title="Carnet d'entraînement"></iframe>`;
    document.body.append(f);
    f.querySelector("#c-retour").onclick = fermerCarnet;
    const ifr = f.querySelector("iframe");
    carnetPret = new Promise((ok) => {
      ifr.addEventListener("load", () => {
        const t0 = Date.now();
        const attendre = () => {
          // prêt quand les onglets et les chips des clubs sont affichés (les données sont arrivées)
          let pret = false; try { const d = ifr.contentDocument; pret = !!d.querySelector("#tabs [data-tab]") && !!d.querySelector("#view [data-club], #view .row, #view .card"); } catch (e) {}
          if (pret || Date.now() - t0 > 20000) { f.querySelector(".cload")?.remove(); setTimeout(() => ok(pret), pret ? 300 : 0); } else setTimeout(attendre, 150);
        };
        attendre();
      }, { once: true });
    });
    ifr.src = CARNET_URL + "#accueil";
    return f;
  }
  // clic simulé dans le carnet : il réagit comme si tu avais touché le bouton toi-même
  function cliquer(win, attrs) {
    const doc = win.document, b = doc.createElement("button"); b.type = "button"; b.hidden = true; if ("club" in attrs) b.className = "chip";
    Object.entries(attrs).forEach(([k, v]) => b.setAttribute("data-" + k, v)); doc.body.append(b); b.click(); b.remove();
  }
  async function versCarnet(etapes, titre) {
    const f = fenetreCarnet(); f.classList.add("on"); document.body.classList.add("carnet-on");
    $("#c-titre").textContent = titre || "";
    fermer();
    const pret = await carnetPret;
    const win = f.querySelector("iframe").contentWindow;
    if (!pret) return; // le carnet s'est ouvert mais n'est pas prêt (connexion, maintenance…) : on le laisse tel quel
    try {
      const clubId = etapes.club;
      if (clubId) cliquer(win, { club: clubId });
      if (etapes.tab) cliquer(win, { tab: etapes.tab });
      const fiche = Object.entries(etapes).find(([k]) => !["club", "tab"].includes(k));
      if (fiche) setTimeout(() => cliquer(win, { [fiche[0]]: fiche[1] }), 60);
      win.focus();
    } catch (e) { console.warn("carnet", e); }
  }
  function fermerCarnet() { $("#carnet")?.classList.remove("on"); document.body.classList.remove("carnet-on"); demarrer(); }

  // ---------------------------------------------------------------- Panneau de détail
  function panneau(titre, sous, corps, actions) {
    const p = $("#panneau");
    p.innerHTML = `<button class="fermer" aria-label="Fermer">×</button><h2 id="p-titre">${titre}</h2><div class="sous">${sous}</div>${corps}<div class="actions">${actions.map(([lib, et, prim]) => `<button class="btn ${prim ? "primary" : ""}" data-go='${esc(JSON.stringify(et))}'>${esc(lib)}</button>`).join("")}</div>`;
    p.classList.add("on");
    p.querySelector(".fermer").onclick = fermer;
    p.querySelectorAll("[data-go]").forEach((b) => (b.onclick = () => versCarnet(JSON.parse(b.dataset.go), b.dataset.titre || b.textContent.trim())));
  }
  const fermer = () => $("#panneau").classList.remove("on");
  const liste = (l, vide) => (l.length ? `<ul>${l.join("")}</ul>` : `<p class="vide">${vide}</p>`);
  // une ligne cliquable qui ouvre directement la fiche dans le carnet
  const li = (t, s, et) => (et ? `<li><button class="ligne" data-go='${esc(JSON.stringify(et))}' data-titre="${esc(String(t).replace(/<[^>]+>/g, ""))}"><span>${t}${s ? `<small>${s}</small>` : ""}</span><b aria-hidden="true">›</b></button></li>` : `<li>${t}${s ? `<small>${s}</small>` : ""}</li>`);
  const DISC = { tir: "le tir compté", campagne: "le parcours campagne", run: "le run-archery", flechettes: "les fléchettes", "3d": "le parcours 3D" };

  function ouvrir(cle) {
    const [type, cid, aid] = cle.split(":"), m = MODELE, q = m.clubs.find((x) => x.c.id === cid), nom = q ? esc(q.c.nom) : "";
    if (type === "quartier" && q) return allerA(cid);
    if (type === "qg") return panneau("🏢 Ton QG", "Les réglages du carnet", `<p class="vide">Tes paramètres, l'accès des encadrants, les thèmes et les sauvegardes.</p>`, [["Ouvrir les paramètres", { tab: "parametres" }, true]]);
    if (type === "docs") return panneau("📚 Bibliothèque", "Documents, fiches et exercices", `<p class="vide">Tous tes documents et fiches d'exercices.</p>`, [["Ouvrir les documents", { tab: "exos" }, true]]);
    if (type === "rgpd") return panneau("🔒 Bureau RGPD", m.rgpd.length ? `${m.rgpd.length} demande${m.rgpd.length > 1 ? "s" : ""} de suppression à traiter sous 30 jours` : "Aucune demande en cours",
      liste(m.rgpd.map(({ x, a }) => li(esc(a ? fullName(a) : "Archer déjà supprimé"), `demandée le ${new Date(x.createdAt || 0).toLocaleDateString("fr-FR")} · à faire avant le ${new Date((x.createdAt || 0) + 30 * 864e5).toLocaleDateString("fr-FR")}`, { club: "all", tab: "accueil" })), "Rien à faire."), [["Traiter dans le carnet", { club: "all", tab: "accueil" }, true]]);
    if (type === "partenaires") return panneau("★ Partenaires", m.retours.length ? `${m.retours.length} nouveau${m.retours.length > 1 ? "x" : ""} retour${m.retours.length > 1 ? "s" : ""}` : "Pas de nouveau retour",
      liste(m.retours.slice(0, 12).map((r) => { const a = m.archersTous.find((x) => x.id === r.archerId); return li(esc(a ? fullName(a) : ""), esc(String(r.texte || "").slice(0, 120)), { tab: "retours" }); }), "Tout est lu."), [["Ouvrir Partenaires", { tab: "retours" }, true]]);
    if (!q) return;
    if (type === "inscriptions") return panneau("🏛️ Accueil · " + nom, q.inscriptions.length ? `${q.inscriptions.length} inscription${q.inscriptions.length > 1 ? "s" : ""} à valider` : "Aucune inscription en attente",
      liste(q.inscriptions.map((i) => li(esc(`${i.prenom || ""} ${i.nom || ""}`.trim()), esc([(i.arcs || []).join(", "), new Date(i.createdAt || 0).toLocaleDateString("fr-FR")].filter(Boolean).join(" · ")), { club: cid, tab: "archers", insc: i.id })), "Rien à valider."), [["Voir les archers du club", { club: cid, tab: "archers" }, true]]);
    if (type === "seances") return panneau("🎯 Pas de tir · " + nom, q.seances.length ? "Séances à venir · touche une séance pour l'ouvrir" : "Aucune séance prévue",
      liste(q.seances.slice(0, 8).map((s) => li(esc(fmtDate(s.date)) + (s.heure ? " · " + esc(s.heure) : ""), esc(s.titre || s.theme || s.lieu || ""), { club: cid, tab: "seances", seance: s.id })), "Crée les prochaines séances dans le carnet."), [["Toutes les séances", { club: cid, tab: "seances" }, true]]);
    if (type === "concours") return panneau("🏟️ Stade · " + nom, q.concours.length ? "Concours à venir · touche un concours pour l'ouvrir" : "Aucun concours à venir",
      liste(q.concours.slice(0, 8).map((c) => li(esc(c.nom || c.lieu || "Concours"), esc([fmtDate(c.date), c.lieu].filter(Boolean).join(" · ")), { club: cid, tab: "concours", concours: c.id })), "Rien de prévu pour l'instant."), [["Tout le calendrier", { club: cid, tab: "concours" }, true]]);
    if (type === "materiel") return panneau("🔧 Atelier · " + nom, q.aReparer.length ? `${q.aReparer.length} à réparer · touche un élément pour l'ouvrir` : "Tout le matériel est en état",
      liste(q.aReparer.map((x) => li(esc(x.nom || x.type || "Matériel"), x.etat === "hs" ? "hors service" : "à réparer", { club: cid, tab: "materiel", mat: x.id })), `${q.mat.length} élément${q.mat.length > 1 ? "s" : ""} dans l'atelier, rien à réparer.`), [["Tout le matériel", { club: cid, tab: "materiel" }, true]]);
    if (type === "archers") return panneau("🏘️ Archers · " + nom, `${q.archers.length} archer${q.archers.length > 1 ? "s" : ""}, par ordre alphabétique · touche un nom pour ouvrir sa fiche`,
      liste(q.archers.map((x) => li(esc(fullName(x.a)), quoiDeNeuf(x), { club: cid, tab: "archers", archer: x.a.id })), "Pas encore d'archer dans ce club."), [["Tous les archers", { club: cid, tab: "archers" }, true]]);
    if (type === "archer") { const x = q.archers.find((y) => y.a.id === aid); if (!x) return;
      return panneau("🏠 " + esc(fullName(x.a)), nom, `<p class="vide">${quoiDeNeuf(x) || "Rien de nouveau."}</p>`, [["Ouvrir sa fiche", { club: cid, tab: "archers", archer: x.a.id }, true]]); }
  }
  // zoom en douceur sur un quartier
  function allerA(cid) {
    const g = document.querySelector(`[data-quartier="${CSS.escape(cid)}"]`); if (!g) return;
    const bb = g.getBBox(), r = $("#scene").getBoundingClientRect(), marge = 40;
    let w = bb.width + marge * 2, h = bb.height + marge * 2; if (w / h < r.width / r.height) w = h * r.width / r.height; else h = w * r.height / r.width;
    animerVers({ x: bb.x + bb.width / 2 - w / 2, y: bb.y + bb.height / 2 - h / 2, w, h });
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
    dessiner();
  }
  window.addEventListener("DOMContentLoaded", () => {
    sb = window.supabase.createClient(CFG.supabaseUrl, CFG.supabaseAnonKey, { auth: { persistSession: true, autoRefreshToken: true } });
    interactions();
    $("#b-maj").onclick = () => demarrer();
    $("#b-carnet").onclick = () => versCarnet({ tab: "accueil" }, "Accueil");
    addEventListener("resize", () => MODELE && vue());
    document.addEventListener("visibilitychange", () => { if (!document.hidden && MODELE && !document.body.classList.contains("carnet-on")) demarrer(); });
    demarrer();
    if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});
  });

})();
