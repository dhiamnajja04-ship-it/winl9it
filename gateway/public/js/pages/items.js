import { api, session } from '../api.js';
import { photoForm } from '../photo.js';
import { $, $$, act, ask, badge, CATEGORIES, date, distanceKm, formValues, html, icon, isObjectId, kindTag, label, options, pager, raw, render, today } from '../ui.js';

// Les deux types d'annonce ont la même API (Lost Item Service et Found Item Service)
export const KINDS = {
  lost: { api: '/api/lost-items', label: 'Objet perdu', plural: 'Objets perdus', when: 'Date de la perte', list: '#/perdus' },
  found: { api: '/api/found-items', label: 'Objet retrouvé', plural: 'Objets retrouvés', when: 'Date de la découverte', list: '#/retrouves' },
};

// Quelques lieux (coordonnées GPS) pour placer une annonce sans carte
const PLACES = [
  ['Tunis, centre-ville', 36.8065, 10.1815], ['ESPRIT, El Ghazela', 36.8992, 10.1894], ['Ariana', 36.8625, 10.1956],
  ['La Marsa', 36.8782, 10.3247], ['Ben Arous', 36.7531, 10.2189], ['Bizerte', 37.2744, 9.8739], ['Béja', 36.7256, 9.1817],
  ['Jendouba', 36.5011, 8.7802], ['Le Kef', 36.1742, 8.7049], ['Nabeul', 36.4561, 10.7376], ['Hammamet', 36.4, 10.6167],
  ['Sousse', 35.8256, 10.636], ['Monastir', 35.7643, 10.8113], ['Kairouan', 35.6781, 10.0963], ['Sfax', 34.7406, 10.7603],
  ['Gafsa', 34.425, 8.7842], ['Gabès', 33.8815, 10.0982], ['Médenine', 33.3549, 10.5055],
];

/** Image d'une annonce : sa première photo, sinon l'icône de sa catégorie sur la couleur perdu / retrouvé */
const picture = (kind, item) => (item.photos && item.photos[0]
  ? html`<img src="${item.photos[0].url}" alt="Photo : ${item.title}" loading="lazy" />` : icon(item.category));

/** Carte d'une annonce (liste, accueil) */
export function itemCard(kind, item) {
  return html`<a class="card item-card" href="#/annonce/${kind}/${item._id}">
    <div class="thumb ${kind}">${picture(kind, item)}${kindTag(kind)}</div>
    <div class="body">
      <h3>${item.title}</h3>
      <div class="muted small">${item.place || 'Lieu non précisé'}</div>
      <div class="muted small">${date(item.date)}${item.status === 'OUVERTE' ? '' : html` · ${label(item.status)}`}</div>
    </div></a>`;
}

/** Une moitié de correspondance : photo, titre, lieu (item = null : annonce supprimée) */
const half = (kind, item) => html`<div class="half"><div class="thumb mini ${kind}">${item ? picture(kind, item) : icon('cross')}</div>
  <div>${kindTag(kind)}<b>${item ? item.title : 'Annonce supprimée'}</b>${item ? html`<span class="muted small">${item.place || 'Lieu non précisé'}</span>` : ''}</div></div>`;

/** Score d'une correspondance : un anneau moitié perdu (corail), moitié retrouvé (vert) */
export const scoreRing = (score) => html`<div class="ring" title="Score sur 100"><b class="score">${Math.round(score)}</b><span class="muted small">sur 100</span></div>`;

/** Une correspondance : l'objet perdu à gauche, l'objet retrouvé à droite, le score au milieu */
export const pairCard = (m, lost, found, action = 'Ouvrir') => html`<div class="card pair">${half('lost', lost)}${scoreRing(m.score)}${half('found', found)}
  <div class="pair-end">${badge(m.status)}<a class="btn btn-sm" href="#/correspondance/${m._id}">${action}</a></div></div>`;

/** Liste publique : recherche, filtres, tri, pagination. Tout est dans l'adresse : le bouton Retour retrouve la même liste */
export async function itemList(root, kind, { query }) {
  const k = KINDS[kind];
  const filters = { q: query.get('q') || '', category: query.get('category') || '', status: query.get('status') ?? 'OUVERTE', sort: query.get('sort') || '' };
  const page = Number(query.get('page')) || 1;
  const go = (values, p = 1) => { location.hash = `${k.list}?${new URLSearchParams({ ...values, page: p })}`; };
  const params = new URLSearchParams({ ...filters, page, limit: 12 });
  for (const [key, value] of [...params]) if (!value) params.delete(key);
  const res = await api('GET', `${k.api}?${params}`);
  render(root, html`
    <div class="row"><h1>${k.plural}</h1><span class="spacer"></span>
      <a class="btn btn-soft" href="#/publier?type=${kind}">${icon('plus')}${kind === 'lost' ? 'J\'ai perdu un objet' : 'J\'ai trouvé un objet'}</a></div>
    <p class="lead">${res.total} ${res.total > 1 ? 'annonces' : 'annonce'}</p>
    <form class="filters card" id="filters">
      <div><label for="q">Recherche</label><input id="q" name="q" type="search" value="${filters.q}" placeholder="Titre, description, lieu…" /></div>
      <div><label for="category">Catégorie</label><select id="category" name="category">${options(['', ...CATEGORIES], filters.category, 'Toutes')}</select></div>
      <div><label for="status">Statut</label><select id="status" name="status">${['', 'OUVERTE', 'ARCHIVÉE', 'FERMÉE'].map((s) =>
        html`<option value="${s}" ${s === filters.status ? raw('selected') : ''}>${s ? label(s) : 'Tous'}</option>`)}</select></div>
      <div><label for="sort">Tri</label><select id="sort" name="sort">
        <option value="recent">Plus récentes</option>
        <option value="date" ${filters.sort === 'date' ? raw('selected') : ''}>${k.when}</option>
        <option value="ancien" ${filters.sort === 'ancien' ? raw('selected') : ''}>Plus anciennes</option></select></div>
      <button class="btn btn-primary">Rechercher</button>
    </form>
    ${res.data.length ? html`<div class="cards">${res.data.map((i) => itemCard(kind, i))}</div>`
    : html`<div class="card empty"><p>Aucune annonce ne correspond à cette recherche.</p><a class="btn" href="${k.list}">Effacer les filtres</a></div>`}`);
  $('#filters', root).onsubmit = (e) => { e.preventDefault(); go(formValues(e.target)); };
  root.append(pager(res.page, res.pages, (p) => go(filters, p)));
}

/** Détail d'une annonce : photos, détail secret (si visible), actions de l'auteur, correspondances */
export async function itemDetail(root, kind, id) {
  const k = KINDS[kind];
  if (!k) throw new Error('Type d\'annonce inconnu');
  const { data: item } = await api('GET', `${k.api}/${id}`);
  const user = session.user();
  const isAuthor = Boolean(user) && user.id === item.userId;
  const canManage = isAuthor || session.isModerator();
  const side = kind === 'lost' ? 'lostItemId' : 'foundItemId';
  const all = (await api('GET', `/api/matches?q=${id}&limit=50`).catch(() => ({ data: [] }))).data.filter((m) => m[side] === id);
  // Les 10 meilleures, avec le titre et la photo de l'autre annonce
  const matches = all.sort((a, b) => b.score - a.score).slice(0, 10);
  const other = kind === 'lost' ? 'found' : 'lost';
  const others = await fetchItems(other, matches.map((m) => m[`${other}ItemId`]));
  const pair = (m) => {
    const o = others.get(m[`${other}ItemId`]);
    const canAsk = kind === 'lost' && isAuthor && ['PROPOSÉ', 'CONFIRMÉ'].includes(m.status);
    return pairCard(m, kind === 'lost' ? item : o, kind === 'lost' ? o : item, canAsk ? 'C\'est le mien' : 'Ouvrir');
  };
  const closed = item.status === 'FERMÉE';
  const reason = (item.closedReason || '').replace(/ \(demande [^)]*\)$/, ''); // sans l'identifiant technique de la demande

  render(root, html`
    <p><a href="${k.list}">← ${k.plural}</a></p>
    <div class="grid grid-2">
      <div class="card stack">
        <div class="photos">${item.photos.length ? item.photos.map((p) => html`<div class="photo"><a href="${p.url}" target="_blank"><img src="${p.url}" alt="Photo : ${item.title}" /></a>
          ${canManage ? html`<button class="btn btn-sm" data-media="${p._id}" title="Supprimer la photo" aria-label="Supprimer la photo">${icon('cross')}</button>` : ''}</div>`)
    : html`<div class="thumb big ${kind}">${icon(item.category)}</div>`}</div>
        ${canManage && !closed && item.photos.length < 5 ? html`<form id="upload"><label for="photo">Ajouter une photo (${item.photos.length} sur 5)</label>
          <div class="row"><input type="file" id="photo" name="photo" accept="image/jpeg,image/png" required style="flex:1" />
          <button class="btn btn-soft">Ajouter</button></div><div class="hint">JPEG ou PNG. La photo est réduite et sa position GPS est retirée.</div></form>` : ''}
      </div>
      <div class="card stack">
        <div class="row">${kindTag(kind)}${badge(item.status)}<span class="chip">${item.category}</span></div>
        <h1>${item.title}</h1>
        <p>${item.description}</p>
        <div class="facts"><span>${icon('pin')}${item.place || 'Lieu non précisé'}</span><span>${icon('calendar')}${k.when} : ${date(item.date)}</span></div>
        ${item.secretDetail ? html`<div class="secret">${icon('lock')}<div><b>Détail secret</b> ${item.secretDetail}<div class="small">Visible par l'auteur et les modérateurs seulement.</div></div></div>` : ''}
        ${closed ? html`<div class="muted small">Fermée le ${date(item.closedAt)}${reason ? ` : ${reason}` : ''}</div>` : ''}
        ${canManage ? html`<div class="row">
          ${item.status === 'OUVERTE' ? html`<button class="btn btn-sm" data-status="ARCHIVÉE">Archiver</button>` : ''}
          ${item.status === 'ARCHIVÉE' ? html`<button class="btn btn-sm" data-status="OUVERTE">Rouvrir</button>` : ''}
          ${item.status === 'OUVERTE' ? html`<button class="btn btn-sm" data-status="FERMÉE">Marquer comme fermée</button>` : ''}
          <span class="spacer"></span><button class="btn btn-sm btn-danger" id="delete">Supprimer</button></div>` : ''}
      </div>
    </div>
    <h2 class="section">Correspondances <span class="muted small">(${all.length})</span></h2>
    ${matches.length ? html`<div class="stack">${matches.map(pair)}</div>`
    : html`<div class="card empty">Pas encore de correspondance. Chaque nouvelle annonce est comparée automatiquement.</div>`}`);

  const reload = () => itemDetail(root, kind, id);
  $$('[data-status]', root).forEach((b) => { b.onclick = async () => {
    if (await act(b, () => api('PATCH', `${k.api}/${id}/status`, { status: b.dataset.status }), `Annonce : ${label(b.dataset.status)}`)) reload();
  }; });
  $$('[data-media]', root).forEach((b) => { b.onclick = async () => {
    if (await act(b, () => api('DELETE', `${k.api}/${id}/media/${b.dataset.media}`), 'Photo supprimée')) reload();
  }; });
  const del = $('#delete', root);
  if (del) del.onclick = async () => {
    if (await ask({ title: 'Supprimer cette annonce ?', text: 'Ses photos seront supprimées aussi.', ok: 'Supprimer', danger: true }) === null) return;
    if (await act(del, () => api('DELETE', `${k.api}/${id}`), 'Annonce supprimée')) location.hash = k.list;
  };
  const upload = $('#upload', root);
  if (upload) upload.onsubmit = async (e) => {
    e.preventDefault();
    // La photo est préparée DANS act() : le bouton reste désactivé, un double clic ne l'ajoute pas deux fois
    if (await act(e.submitter, async () => api('POST', `${k.api}/${id}/media`, undefined, { form: await photoForm(upload.photo.files[0]) }), 'Photo ajoutée')) reload();
  };
}

/** Publier une annonce (perdue ou retrouvée), puis ses photos */
export async function publish(root, { query }) {
  const isFound = query.get('type') === 'found'; // liens « J'ai perdu » / « J'ai trouvé » de l'accueil
  render(root, html`
    <div class="narrow">
    <h1>Publier une annonce</h1>
    <p class="lead">Dès la publication, WinL9it cherche les annonces qui lui ressemblent.</p>
    <form class="card" id="f">
      <div class="pick field">
        <label class="lost"><input type="radio" name="kind" value="lost" ${isFound ? '' : raw('checked')} /> J'ai perdu un objet</label>
        <label class="found"><input type="radio" name="kind" value="found" ${isFound ? raw('checked') : ''} /> J'ai trouvé un objet</label>
      </div>
      <fieldset><legend>1. L'objet</legend>
        <div class="fields">
          <div class="field"><label for="title">Titre</label><input id="title" name="title" required minlength="3" maxlength="100" placeholder="Ex. Clés de voiture Peugeot" /></div>
          <div class="field"><label for="category">Catégorie</label><select id="category" name="category">${options(CATEGORIES, 'Autre')}</select></div>
        </div>
        <div class="field"><label for="description">Description</label><textarea id="description" name="description" required minlength="10" maxlength="2000" placeholder="Couleur, marque, signes particuliers…"></textarea></div>
      </fieldset>
      <fieldset><legend>2. Le lieu et la date</legend>
        <div class="fields">
          <div class="field"><label for="preset">Ville ou campus</label><select id="preset" required>
            <option value="">Choisissez un lieu</option>${PLACES.map(([name], i) => html`<option value="${i}">${name}</option>`)}</select>
            <button type="button" class="btn btn-sm" id="geo" style="margin-top:8px">${icon('pin')}Ma position</button></div>
          <div class="field"><label for="place">Endroit précis (facultatif)</label><input id="place" name="place" maxlength="70" placeholder="Ex. gare, café, bus 23…" />
            <div class="hint" id="geo-text" role="status"></div></div>
        </div>
        <div class="field short"><label id="when" for="date">Date de la perte</label><input type="date" id="date" name="date" required max="${today()}" value="${today()}" /></div>
      </fieldset>
      <fieldset><legend id="step-3">3. Les photos</legend>
        <div class="field" id="secret-field" hidden><label for="secretDetail">Détail secret</label><input id="secretDetail" name="secretDetail" minlength="3" maxlength="200" placeholder="Ex. une gravure, le fond d'écran, ce qu'il y a dedans…" />
          <div class="hint">Jamais affiché publiquement : il permettra au modérateur de vérifier le vrai propriétaire.</div></div>
        <div class="field"><label for="photos">Photos (facultatif, 5 au plus)</label><input type="file" id="photos" name="photos" accept="image/jpeg,image/png" multiple />
          <div class="hint">Évitez les visages, les noms et les papiers. La position GPS des photos est retirée avant l'envoi.</div></div>
      </fieldset>
      <button class="btn btn-primary">Publier l'annonce</button>
    </form></div>`);
  const form = $('#f', root);
  const preset = $('#preset', root);
  const info = $('#geo-text', root);
  let position = null; // { lat, lng } du lieu choisi, ou position du navigateur
  preset.onchange = () => {
    const place = PLACES[preset.value];
    position = place ? { lat: place[1], lng: place[2] } : null;
    info.textContent = '';
  };
  // Marche sur http://localhost et en HTTPS seulement (règle des navigateurs)
  $('#geo', root).onclick = () => {
    const failed = () => { info.textContent = 'Position indisponible : choisissez un lieu dans la liste.'; };
    if (!navigator.geolocation) return failed();
    info.textContent = 'Recherche de votre position…';
    navigator.geolocation.getCurrentPosition(({ coords }) => {
      // 3 décimales, soit environ 100 m : assez pour comparer deux lieux, sans donner une adresse exacte
      const here = { lat: Number(coords.latitude.toFixed(3)), lng: Number(coords.longitude.toFixed(3)) };
      const km = (i) => distanceKm(here, { lat: PLACES[i][1], lng: PLACES[i][2] });
      const nearest = PLACES.map((p, i) => i).sort((a, b) => km(a) - km(b))[0];
      preset.value = nearest;
      position = here;
      info.textContent = `Position trouvée, à ${kmText(km(nearest))} de ${PLACES[nearest][0]}.`;
    }, failed, { timeout: 10000 });
  };
  const showKind = () => {
    const found = form.kind.value === 'found';
    $('#secret-field', root).hidden = !found;
    form.secretDetail.required = found;
    $('#step-3', root).textContent = found ? '3. Le détail secret et les photos' : '3. Les photos';
    $('#when', root).textContent = found ? 'Date de la découverte' : 'Date de la perte';
  };
  form.onchange = showKind;
  showKind();
  form.onsubmit = async (e) => {
    e.preventDefault();
    const v = formValues(form);
    const k = KINDS[v.kind];
    const city = PLACES[preset.value][0];
    const body = { title: v.title, description: v.description, category: v.category, date: v.date,
      place: v.place.trim() ? `${v.place.trim()}, ${city}` : city, location: position, ...(v.kind === 'found' ? { secretDetail: v.secretDetail } : {}) };
    // Le bouton reste désactivé jusqu'à la dernière photo : un double clic ne crée pas deux annonces
    const created = await act(e.submitter, async () => {
      const { data } = await api('POST', k.api, body);
      for (const file of [...form.photos.files].slice(0, 5)) {
        await act(null, async () => api('POST', `${k.api}/${data._id}/media`, undefined, { form: await photoForm(file) }));
      }
      return data;
    }, 'Annonce publiée');
    if (created) location.hash = `#/annonce/${v.kind}/${created._id}`;
  };
}

/** « 850 m » ou « 12,4 km » */
export const kmText = (km) => (km < 1 ? `${Math.round(km * 100) * 10} m` : `${km.toFixed(km < 10 ? 1 : 0).replace('.', ',')} km`);

/** Mes annonces (perdues et retrouvées) */
export async function mine(root) {
  const [lost, found] = await Promise.all(['lost', 'found'].map((k) => api('GET', `${KINDS[k].api}/mine?limit=100`)));
  const list = (kind, res) => (res.data.length
    ? html`<div class="cards">${res.data.map((i) => itemCard(kind, i))}</div>`
    : html`<div class="card empty">Vous n'avez rien publié ici. <a href="#/publier?type=${kind}">Publier une annonce</a></div>`);
  render(root, html`<h1>Mes annonces</h1>
    <h2 class="section">Objets perdus <span class="muted small">(${lost.total})</span></h2>${list('lost', lost)}
    <h2 class="section">Objets retrouvés <span class="muted small">(${found.total})</span></h2>${list('found', found)}`);
}

/** Une annonce (Lost ou Found Item Service) ; null si elle n'existe pas (ou plus), undefined si le service est éteint */
export async function fetchItem(kind, id) {
  if (!isObjectId(id)) return null;
  try { return (await api('GET', `${KINDS[kind].api}/${id}`)).data; } catch (e) { return [400, 404].includes(e.status) ? null : undefined; }
}

/** Plusieurs annonces à la fois : Map id → annonce. Un même id n'est demandé qu'une fois */
export async function fetchItems(kind, ids) {
  const unique = [...new Set(ids)];
  const items = await Promise.all(unique.map((id) => fetchItem(kind, id)));
  return new Map(unique.map((id, i) => [id, items[i]]));
}
