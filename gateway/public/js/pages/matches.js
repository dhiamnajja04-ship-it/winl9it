import { api, session } from '../api.js';
import { $, $$, act, ask, badge, dateTime, distanceKm, html, icon, kindTag, label, pager, progress, render } from '../ui.js';
import { KINDS, fetchItem, fetchItems, kmText, pairCard, scoreRing } from './items.js';

const STATUSES = ['PROPOSÉ', 'CONFIRMÉ', 'RESTITUÉ', 'REJETÉ', ''];

/** Les cartes d'une liste de correspondances, avec les deux annonces de chacune (titre, photo, lieu) */
async function pairs(list) {
  const [lost, found] = await Promise.all([fetchItems('lost', list.map((m) => m.lostItemId)), fetchItems('found', list.map((m) => m.foundItemId))]);
  return html`<div class="stack">${list.map((m) => pairCard(m, lost.get(m.lostItemId), found.get(m.foundItemId)))}</div>`;
}

/**
 * Correspondances : un modérateur voit toutes les correspondances (par statut) ;
 * un utilisateur voit celles de SES annonces (le Matching Service ne connaît que des ids d'annonces).
 */
export async function matchList(root, params, status = 'PROPOSÉ', page = 1) {
  if (session.isModerator()) {
    const res = await api('GET', `/api/matches?${new URLSearchParams({ ...(status ? { status } : {}), page, limit: 10 })}`);
    const cards = await pairs(res.data);
    render(root, html`<h1>Correspondances</h1><p class="lead">${res.total} ${res.total > 1 ? 'correspondances' : 'correspondance'} dans cette liste.</p>
      <div class="tabs">${STATUSES.map((s) => html`<button class="btn btn-sm ${s === status ? 'active' : ''}" data-s="${s}">${s ? label(s) : 'Toutes'}</button>`)}</div>
      ${res.data.length ? cards : html`<div class="card empty">Aucune correspondance</div>`}`);
    $$('[data-s]', root).forEach((b) => { b.onclick = () => matchList(root, params, b.dataset.s, 1); });
    root.append(pager(res.page, res.pages, (p) => matchList(root, params, status, p)));
    return;
  }
  // Mes annonces, puis les correspondances de chacune
  const [lost, found] = await Promise.all(['lost', 'found'].map((k) => api('GET', `${KINDS[k].api}/mine?limit=100`)));
  const mine = [...lost.data.map((i) => ['lostItemId', i]), ...found.data.map((i) => ['foundItemId', i])];
  const lists = await Promise.all(mine.map(([side, item]) => api('GET', `/api/matches?q=${item._id}&limit=50`)
    .then((r) => r.data.filter((m) => m[side] === item._id))));
  const all = lists.flat().sort((a, b) => b.score - a.score);
  const cards = await pairs(all.slice(0, 30));
  render(root, html`<h1>Mes correspondances</h1>
    <p class="lead">Les annonces qui ressemblent aux vôtres, de la plus probable à la moins probable.</p>
    ${all.length ? cards : html`<div class="card empty">Aucune correspondance pour le moment. Vous recevrez une notification dès qu'il y en aura une.</div>`}`);
}

/** Étapes faites et phrase « et maintenant ? », d'après la correspondance et la demande de l'utilisateur */
export function returnState(match, request) {
  const status = request ? request.status : null;
  if (status === 'RESTITUÉE' || (match && match.status === 'RESTITUÉ')) return { done: 4, next: 'L\'objet a été remis à son propriétaire.' };
  if (status === 'APPROUVÉE') return { done: 3, next: request.returnPlace ? 'La preuve est acceptée. Rendez-vous au lieu indiqué.' : 'La preuve est acceptée. L\'objet va être remis.' };
  if (status === 'REFUSÉE') return { done: 2, refused: true, next: 'La preuve n\'a pas suffi.' };
  if (status === 'EN_ATTENTE') return { done: 2, next: 'Un modérateur compare la preuve au détail secret.' };
  return { done: 1, next: 'Le propriétaire peut demander la restitution.' };
}

/** Détail : score et critères, les deux annonces, historique, avis ; demande de restitution ; décision du modérateur */
export async function matchDetail(root, id) {
  const { data: m } = await api('GET', `/api/matches/${id}`);
  const user = session.user();
  const [lost, found, stats, request] = await Promise.all([
    fetchItem('lost', m.lostItemId),
    fetchItem('found', m.foundItemId),
    api('GET', `/api/feedbacks/stats/${id}`).then((r) => r.data).catch(() => null),
    // La demande déjà faite pour cette correspondance (un utilisateur ne reçoit que les siennes)
    user ? api('GET', `/api/verifications?matchId=${id}&limit=1`).then((r) => r.data[0]).catch(() => null) : null,
  ]);
  const isOwner = user && lost && lost.userId === user.id;
  const active = request && ['EN_ATTENTE', 'APPROUVÉE'].includes(request.status);
  const canRequest = isOwner && !active && ['PROPOSÉ', 'CONFIRMÉ'].includes(m.status);
  const canModerate = session.isModerator() && ['PROPOSÉ', 'CONFIRMÉ'].includes(m.status);
  const state = returnState(m, request);
  const away = lost && found && lost.location && found.location ? distanceKm(lost.location, found.location) : null;

  const side = (kind, item) => html`<div class="card stack">
    <div class="row">${kindTag(kind)}</div>
    ${item ? html`<h2><a href="#/annonce/${kind}/${item._id}">${item.title}</a></h2>
      ${item.photos[0] ? html`<img class="wide-photo" src="${item.photos[0].url}" alt="Photo : ${item.title}" />` : ''}
      <p>${item.description}</p><div class="facts"><span>${icon('pin')}${item.place || 'Lieu non précisé'}</span></div>`
    : html`<p class="muted">Annonce supprimée</p>`}</div>`;
  const crit = (name, v) => html`<div class="crit"><span>${name}</span><div class="bar"><span style="width:${Math.round(v)}%"></span></div><b>${Math.round(v)}</b></div>`;

  render(root, html`
    <h1>Est-ce le même objet ?</h1>
    <div class="card match-head">
      ${scoreRing(m.score)}
      <div class="stack"><div class="row">${badge(m.status)}<span class="chip">${m.category}</span><span class="muted small">Trouvée le ${dateTime(m.createdAt)}</span></div>
        ${m.status === 'REJETÉ' ? html`<p>Cette correspondance a été écartée.</p>` : html`${progress(state.done, state.refused)}<p>${state.next}</p>`}</div>
      <div>${crit('Catégorie', m.criteria.categoryScore)}${crit('Description', m.criteria.descriptionScore)}
        ${crit('Lieu', m.criteria.locationScore)}${crit('Date', m.criteria.dateScore)}
        ${away === null ? '' : html`<div class="muted small">Les deux lieux sont à ${kmText(away)} l'un de l'autre.</div>`}</div>
    </div>
    <div class="grid grid-2 gap-top">${side('lost', lost)}${side('found', found)}</div>
    <div class="grid grid-2 gap-top">
      <div class="card stack">
        ${canRequest ? html`<h2>C'est votre objet ?</h2>
          <p class="muted small">Décrivez un détail que seul le propriétaire connaît. Un modérateur le comparera au détail secret.</p>
          <form id="request"><label for="proof">Votre preuve</label><textarea id="proof" name="proof" required minlength="10" maxlength="1000" placeholder="Ex. il y a une photo de mariage dans le portefeuille…"></textarea>
          <button class="btn btn-primary" style="margin-top:8px">Demander la restitution</button></form>` : ''}
        ${active ? html`<h2>Demande en cours</h2><p><a class="btn btn-soft" href="#/demandes">Voir la demande</a></p>` : ''}
        ${canModerate ? html`<h2>Modération</h2><div class="row">
          ${m.status === 'PROPOSÉ' ? html`<button class="btn btn-success" data-status="CONFIRMÉ">Confirmer</button>` : ''}
          <button class="btn btn-danger" data-status="REJETÉ">Écarter</button></div>` : ''}
        <h2>Votre avis</h2>
        <p class="muted small">Ces deux annonces parlent-elles du même objet ?${stats && stats.total ? ` ${stats.total} avis, ${stats.tauxPrecision} % positifs.` : ''}</p>
        ${user ? html`<div class="row"><button class="btn" data-ok="true">${icon('check')}Oui</button><button class="btn" data-ok="false">${icon('cross')}Non</button></div>`
          : html`<a href="#/connexion">Connectez-vous pour donner votre avis</a>`}
      </div>
      <div class="card"><h2>Historique</h2><ul class="timeline">${m.history.map((h) => html`<li><b>${label(h.to)}</b>
        <span class="muted small">${dateTime(h.date)}</span><br /><span class="small">${h.comment || ''}</span></li>`)}</ul></div>
    </div>`);

  const reload = () => matchDetail(root, id);
  const form = $('#request', root);
  if (form) form.onsubmit = async (e) => {
    e.preventDefault();
    const ok = await act(e.submitter, () => api('POST', '/api/verifications', { matchId: id, proof: form.proof.value }), 'Demande envoyée à un modérateur');
    if (ok) location.hash = '#/demandes';
  };
  $$('[data-status]', root).forEach((b) => { b.onclick = async () => {
    const reject = b.dataset.status === 'REJETÉ';
    const comment = await ask({ title: reject ? 'Écarter cette correspondance ?' : 'Confirmer cette correspondance ?',
      field: 'Commentaire (facultatif)', ok: reject ? 'Écarter' : 'Confirmer', danger: reject });
    if (comment === null) return; // « Annuler » : rien n'est envoyé, on ne change rien
    if (await act(b, () => api('PATCH', `/api/matches/${id}/status`, { status: b.dataset.status, comment }), `Correspondance : ${label(b.dataset.status)}`)) reload();
  }; });
  // Avis : la gateway remplace userId par l'utilisateur du token
  $$('[data-ok]', root).forEach((b) => { b.onclick = async () => {
    if (await act(b, () => api('POST', '/api/feedbacks', { matchId: id, userId: user.id, isCorrect: b.dataset.ok === 'true' }), 'Merci pour votre avis')) reload();
  }; });
}
