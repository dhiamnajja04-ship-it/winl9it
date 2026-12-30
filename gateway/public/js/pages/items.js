import { api, session } from '../api.js';
import { $, $$, act, badge, CATEGORIES, date, formValues, html, ICONS, isObjectId, options, pager, raw, render, toast, today } from '../ui.js';

// Les deux types d'annonce ont la même API (Lost Item Service et Found Item Service)
export const KINDS = {
  lost: { api: '/api/lost-items', label: 'Objet perdu', plural: 'Objets perdus', when: 'Date de la perte', list: '#/perdus' },
  found: { api: '/api/found-items', label: 'Objet retrouvé', plural: 'Objets retrouvés', when: 'Date de la découverte', list: '#/retrouves' },
};

// Quelques lieux (coordonnées GPS) pour remplir la position sans carte
const PLACES = [
  ['Tunis — centre-ville', 36.8065, 10.1815], ['ESPRIT — El Ghazela', 36.8992, 10.1894], ['Ariana', 36.8625, 10.1956],
  ['La Marsa', 36.8782, 10.3247], ['Ben Arous', 36.7531, 10.2189], ['Bizerte', 37.2744, 9.8739], ['Nabeul', 36.4561, 10.7376],
  ['Sousse', 35.8256, 10.636], ['Monastir', 35.7643, 10.8113], ['Sfax', 34.7406, 10.7603],
];

/** Carte d'une annonce (liste, accueil) */
export function itemCard(kind, item) {
  const photo = item.photos && item.photos[0];
  return html`<a class="card item-card" href="#/annonce/${kind}/${item._id}">
    <div class="thumb">${photo ? html`<img src="${photo.url}" alt="" loading="lazy" />` : ICONS[item.category] || '📦'}</div>
    <div class="body">
      <div class="row">${badge(item.status)}<span class="chip">${item.category}</span></div>
      <h3>${item.title}</h3>
      <div class="muted small">${item.place || 'Lieu non précisé'} · ${date(item.date)}</div>
    </div></a>`;
}

/** Liste publique : recherche, filtres, tri, pagination */
export async function itemList(root, kind, page = 1, filters = { status: 'OUVERTE' }) {
  const k = KINDS[kind];
  const params = new URLSearchParams({ ...filters, page, limit: 12 });
  for (const [key, value] of [...params]) if (!value) params.delete(key);
  const res = await api('GET', `${k.api}?${params}`);
  render(root, html`
    <h1>${k.plural}</h1>
    <p class="lead">${res.total} annonce(s). Lecture publique : pas besoin d'être connecté.</p>
    <form class="filters card" id="filters">
      <div><label>Recherche</label><input name="q" value="${filters.q || ''}" placeholder="Titre, description, lieu…" /></div>
      <div><label>Catégorie</label><select name="category">${options(['', ...CATEGORIES], filters.category || '')}</select></div>
      <div><label>Statut</label><select name="status">${options(['', 'OUVERTE', 'ARCHIVÉE', 'FERMÉE'], filters.status || '')}</select></div>
      <div><label>Tri</label><select name="sort">
        <option value="recent">Plus récentes</option>
        <option value="date" ${filters.sort === 'date' ? raw('selected') : ''}>${k.when}</option>
        <option value="ancien" ${filters.sort === 'ancien' ? raw('selected') : ''}>Plus anciennes</option></select></div>
      <button class="btn btn-primary">Filtrer</button>
    </form>
    ${res.data.length ? html`<div class="grid grid-items">${res.data.map((i) => itemCard(kind, i))}</div>` : html`<div class="card empty">Aucune annonce</div>`}`);
  $('#filters', root).onsubmit = (e) => { e.preventDefault(); itemList(root, kind, 1, formValues(e.target)); };
  root.append(pager(res.page, res.pages, (p) => itemList(root, kind, p, filters)));
}

/** Détail d'une annonce : photos, détail secret (si visible), actions de l'auteur, correspondances */
export async function itemDetail(root, kind, id) {
  const k = KINDS[kind];
  if (!k) throw new Error('Type d\'annonce inconnu');
  const { data: item } = await api('GET', `${k.api}/${id}`);
  const user = session.user();
  const canManage = Boolean(user) && (user.id === item.userId || session.isModerator());
  const side = kind === 'lost' ? 'lostItemId' : 'foundItemId';
  const matches = (await api('GET', `/api/matches?q=${id}&limit=50`).catch(() => ({ data: [] }))).data.filter((m) => m[side] === id);
  const closed = item.status === 'FERMÉE';

  render(root, html`
    <p><a href="${k.list}">← ${k.plural}</a></p>
    <div class="grid grid-2">
      <div class="card stack">
        <div class="row">${badge(item.status)}<span class="chip">${ICONS[item.category]} ${item.category}</span><span class="spacer"></span><span class="muted small">${k.label}</span></div>
        <h1>${item.title}</h1>
        <p>${item.description}</p>
        <div class="muted">📍 ${item.place || 'Lieu non précisé'} <span class="mono">(${item.location.lat}, ${item.location.lng})</span><br />📅 ${k.when} : ${date(item.date)}</div>
        ${item.secretDetail ? html`<div class="secret">🔒 Détail secret (visible par l'auteur et les modérateurs seulement) : ${item.secretDetail}</div>` : ''}
        ${closed ? html`<div class="muted small">Fermée le ${date(item.closedAt)} : ${item.closedReason || ''}</div>` : ''}
        ${canManage ? html`<div class="row">
          ${item.status === 'OUVERTE' ? html`<button class="btn btn-sm" data-status="ARCHIVÉE">Archiver</button>` : ''}
          ${item.status === 'ARCHIVÉE' ? html`<button class="btn btn-sm" data-status="OUVERTE">Rouvrir</button>` : ''}
          ${item.status === 'OUVERTE' ? html`<button class="btn btn-sm" data-status="FERMÉE">Marquer comme fermée</button>` : ''}
          <span class="spacer"></span><button class="btn btn-sm btn-danger" id="delete">Supprimer</button></div>` : ''}
      </div>
      <div class="card stack">
        <h2>Photos <span class="muted small">(${item.photos.length} / 5)</span></h2>
        <div class="photos">${item.photos.length ? item.photos.map((p) => html`<div class="photo"><a href="${p.url}" target="_blank"><img src="${p.url}" alt="Photo" /></a>
          ${canManage ? html`<button class="btn btn-sm" data-media="${p._id}" title="Supprimer">✕</button>` : ''}</div>`) : html`<span class="muted">Aucune photo</span>`}</div>
        ${canManage && !closed && item.photos.length < 5 ? html`<form id="upload" class="row">
          <input type="file" name="photo" accept="image/jpeg,image/png" required style="flex:1" />
          <button class="btn btn-soft">Ajouter</button></form><div class="hint">JPEG ou PNG, 2 Mo maximum</div>` : ''}
      </div>
    </div>
    <div class="card" style="margin-top:16px">
      <h2>Correspondances trouvées <span class="muted small">(${matches.length})</span></h2>
      ${matches.length ? html`<table><tr><th>Score</th><th>Statut</th><th>${kind === 'lost' ? 'Objet retrouvé' : 'Objet perdu'}</th><th></th></tr>
        ${matches.map((m) => html`<tr><td class="score">${m.score}</td><td>${badge(m.status)}</td>
          <td class="mono">${kind === 'lost' ? m.foundItemId : m.lostItemId}</td>
          <td><a class="btn btn-sm" href="#/correspondance/${m._id}">Voir${kind === 'lost' && user && user.id === item.userId && ['PROPOSÉ', 'CONFIRMÉ'].includes(m.status) ? ' · demander la restitution' : ''}</a></td></tr>`)}</table>`
      : html`<p class="muted">Pas encore de correspondance : le Matching Service compare chaque nouvelle annonce automatiquement.</p>`}
    </div>`);

  const reload = () => itemDetail(root, kind, id);
  $$('[data-status]', root).forEach((b) => { b.onclick = async () => {
    if (await act(b, () => api('PATCH', `${k.api}/${id}/status`, { status: b.dataset.status }), `Statut : ${b.dataset.status}`)) reload();
  }; });
  $$('[data-media]', root).forEach((b) => { b.onclick = async () => {
    if (await act(b, () => api('DELETE', `${k.api}/${id}/media/${b.dataset.media}`), 'Photo supprimée')) reload();
  }; });
  const del = $('#delete', root);
  if (del) del.onclick = async () => {
    if (!confirm('Supprimer cette annonce et ses photos ?')) return;
    if (await act(del, () => api('DELETE', `${k.api}/${id}`), 'Annonce supprimée')) location.hash = k.list;
  };
  const upload = $('#upload', root);
  if (upload) upload.onsubmit = async (e) => {
    e.preventDefault();
    if (await act(e.submitter, () => api('POST', `${k.api}/${id}/media`, undefined, { form: new FormData(upload) }), 'Photo ajoutée')) reload();
  };
}

/** Publier une annonce (perdue ou retrouvée), puis ses photos */
export async function publish(root) {
  render(root, html`
    <h1>Publier une annonce</h1>
    <p class="lead">Dès la publication, le Matching Service cherche les annonces qui lui ressemblent.</p>
    <form class="card" id="f" style="max-width:760px">
      <div class="field row">
        <label class="choice"><input type="radio" name="kind" value="lost" checked /> J'ai perdu un objet</label>
        <label class="choice"><input type="radio" name="kind" value="found" /> J'ai trouvé un objet</label>
      </div>
      <div class="field"><label>Titre</label><input name="title" required minlength="3" maxlength="100" placeholder="Ex. Clés de voiture Peugeot" /></div>
      <div class="field"><label>Description</label><textarea name="description" required minlength="10" maxlength="2000" placeholder="Couleur, marque, signes particuliers…"></textarea></div>
      <div class="fields">
        <div class="field"><label>Catégorie</label><select name="category">${options(CATEGORIES, 'Autre')}</select></div>
        <div class="field"><label id="when">Date de la perte</label><input type="date" name="date" required max="${today()}" value="${today()}" /></div>
      </div>
      <div class="fields">
        <div class="field"><label>Lieu</label><select id="preset">${PLACES.map(([n]) => html`<option>${n}</option>`)}</select></div>
        <div class="field"><label>Précision du lieu</label><input name="place" maxlength="100" placeholder="Ex. Gare, café, bus 23…" /></div>
      </div>
      <div class="fields">
        <div class="field"><label>Latitude</label><input name="lat" type="number" step="any" required /></div>
        <div class="field"><label>Longitude</label><input name="lng" type="number" step="any" required /></div>
        <div class="field"><label>&nbsp;</label><button type="button" class="btn" id="geo">📍 Ma position</button></div>
      </div>
      <div class="field" id="secret-field" hidden><label>Détail secret</label><input name="secretDetail" maxlength="200" placeholder="Ex. une gravure, le fond d'écran, ce qu'il y a dedans…" />
        <div class="hint">Jamais affiché publiquement : il permettra au modérateur de vérifier le vrai propriétaire.</div></div>
      <div class="field"><label>Photos (facultatif, 5 maximum)</label><input type="file" name="photos" accept="image/jpeg,image/png" multiple /></div>
      <button class="btn btn-primary">Publier</button>
    </form>`);
  const form = $('#f', root);
  const setPlace = () => { const [, lat, lng] = PLACES[$('#preset', root).selectedIndex]; form.lat.value = lat; form.lng.value = lng; };
  setPlace();
  $('#preset', root).onchange = setPlace;
  $('#geo', root).onclick = () => navigator.geolocation.getCurrentPosition(
    (p) => { form.lat.value = p.coords.latitude.toFixed(5); form.lng.value = p.coords.longitude.toFixed(5); },
    () => toast('Position indisponible', 'error'));
  form.onchange = () => {
    const found = form.kind.value === 'found';
    $('#secret-field', root).hidden = !found;
    form.secretDetail.required = found;
    $('#when', root).textContent = found ? 'Date de la découverte' : 'Date de la perte';
  };
  form.onsubmit = async (e) => {
    e.preventDefault();
    const v = formValues(form);
    const k = KINDS[v.kind];
    const body = { title: v.title, description: v.description, category: v.category, date: v.date, place: v.place,
      location: { lat: Number(v.lat), lng: Number(v.lng) }, ...(v.kind === 'found' ? { secretDetail: v.secretDetail } : {}) };
    const created = await act(e.submitter, () => api('POST', k.api, body));
    if (!created) return;
    const files = [...form.photos.files].slice(0, 5);
    for (const file of files) {
      const data = new FormData();
      data.append('photo', file);
      await act(null, () => api('POST', `${k.api}/${created.data._id}/media`, undefined, { form: data }));
    }
    toast('Annonce publiée', 'success');
    location.hash = `#/annonce/${v.kind}/${created.data._id}`;
  };
}

/** Mes annonces (perdues et retrouvées) */
export async function mine(root) {
  const [lost, found] = await Promise.all(['lost', 'found'].map((k) => api('GET', `${KINDS[k].api}/mine?limit=100`)));
  const list = (kind, res) => (res.data.length
    ? html`<div class="grid grid-items">${res.data.map((i) => itemCard(kind, i))}</div>`
    : html`<div class="card empty">Aucune annonce. <a href="#/publier">Publier</a></div>`);
  render(root, html`<h1>Mes annonces</h1>
    <h2>Objets perdus <span class="muted small">(${lost.total})</span></h2>${list('lost', lost)}
    <h2 style="margin-top:24px">Objets retrouvés <span class="muted small">(${found.total})</span></h2>${list('found', found)}`);
}

/** Une annonce (Lost ou Found Item Service), ou null si l'id est inconnu ou l'annonce supprimée */
export async function fetchItem(kind, id) {
  if (!isObjectId(id)) return null;
  try { return (await api('GET', `${KINDS[kind].api}/${id}`)).data; } catch (e) { return null; }
}
