import { api, session } from '../api.js';
import { $, $$, act, badge, date, dateTime, html, pager, render } from '../ui.js';
import { KINDS, fetchItem } from './items.js';

const STATUSES = ['PROPOSÉ', 'CONFIRMÉ', 'RESTITUÉ', 'REJETÉ', ''];

/** Ligne d'une correspondance */
const row = (m, mineLabel = '') => html`<tr>
  <td class="score">${m.score}</td><td>${badge(m.status)}</td><td><span class="chip">${m.category}</span></td>
  <td class="mono small">${m.lostItemId}<br />${m.foundItemId}</td><td class="small">${mineLabel}${date(m.createdAt)}</td>
  <td><a class="btn btn-sm" href="#/correspondance/${m._id}">Ouvrir</a></td></tr>`;
const table = (rows) => html`<div class="card"><table><tr><th>Score</th><th>Statut</th><th>Catégorie</th><th>Objet perdu / retrouvé</th><th>Date</th><th></th></tr>${rows}</table></div>`;

/**
 * Correspondances : un modérateur voit toutes les correspondances (par statut) ;
 * un utilisateur voit celles de SES annonces (le Matching Service ne connaît que des ids d'annonces).
 */
export async function matchList(root, params, status = 'PROPOSÉ', page = 1) {
  if (session.isModerator()) {
    const res = await api('GET', `/api/matches?${new URLSearchParams({ ...(status ? { status } : {}), page, limit: 20 })}`);
    render(root, html`<h1>Correspondances</h1><p class="lead">Toutes les correspondances (vue modérateur) : ${res.total}.</p>
      <div class="tabs">${STATUSES.map((s) => html`<button class="btn btn-sm ${s === status ? 'active' : ''}" data-s="${s}">${s || 'Toutes'}</button>`)}</div>
      ${res.data.length ? table(res.data.map((m) => row(m))) : html`<div class="card empty">Aucune correspondance</div>`}`);
    $$('[data-s]', root).forEach((b) => { b.onclick = () => matchList(root, params, b.dataset.s, 1); });
    root.append(pager(res.page, res.pages, (p) => matchList(root, params, status, p)));
    return;
  }
  // Mes annonces, puis les correspondances de chacune
  const [lost, found] = await Promise.all(['lost', 'found'].map((k) => api('GET', `${KINDS[k].api}/mine?limit=100`)));
  const mine = [...lost.data.map((i) => ['lostItemId', i]), ...found.data.map((i) => ['foundItemId', i])];
  const lists = await Promise.all(mine.map(([side, item]) => api('GET', `/api/matches?q=${item._id}&limit=50`)
    .then((r) => r.data.filter((m) => m[side] === item._id).map((m) => ({ m, item })))));
  const all = lists.flat().sort((a, b) => b.m.score - a.m.score);
  render(root, html`<h1>Mes correspondances</h1>
    <p class="lead">Les correspondances trouvées pour vos annonces, de la plus probable à la moins probable.</p>
    ${all.length ? table(all.map(({ m, item }) => row(m, html`<b>${item.title}</b><br />`)))
    : html`<div class="card empty">Aucune correspondance pour le moment. Vous recevrez une notification dès qu'il y en aura une.</div>`}`);
}

/** Détail : score et critères, les deux annonces, historique, avis ; demande de restitution ; décision du modérateur */
export async function matchDetail(root, id) {
  const { data: m } = await api('GET', `/api/matches/${id}`);
  const user = session.user();
  const [lost, found, stats] = await Promise.all([
    fetchItem('lost', m.lostItemId),
    fetchItem('found', m.foundItemId),
    api('GET', `/api/feedbacks/stats/${id}`).then((r) => r.data).catch(() => null),
  ]);
  const isOwner = user && lost && lost.userId === user.id;
  const canRequest = isOwner && ['PROPOSÉ', 'CONFIRMÉ'].includes(m.status);
  const side = (kind, item, itemId) => html`<div class="card">
    <div class="muted small">${KINDS[kind].label}</div>
    ${item ? html`<h3><a href="#/annonce/${kind}/${item._id}">${item.title}</a></h3>${badge(item.status)}
      <p class="small">${item.description}</p>${item.photos[0] ? html`<img src="${item.photos[0].url}" alt="" style="max-width:100%;border-radius:10px" />` : ''}`
    : html`<p class="mono">${itemId}</p><p class="muted small">Annonce inconnue (données de test ou supprimée)</p>`}</div>`;
  const crit = (label, v) => html`<div class="crit"><span>${label}</span><div class="bar"><span style="width:${Math.round(v)}%"></span></div><b>${Math.round(v)}</b></div>`;

  render(root, html`
    <p><a href="#/correspondances">← Correspondances</a></p>
    <div class="card row">
      <div><div class="muted small">Score</div><div class="score" style="font-size:34px">${m.score}</div></div>
      <div>${badge(m.status)} <span class="chip">${m.category}</span><div class="muted small">Créée le ${dateTime(m.createdAt)}</div></div>
      <div class="spacer"></div>
      <div style="min-width:280px">${crit('Catégorie', m.criteria.categoryScore)}${crit('Description', m.criteria.descriptionScore)}
        ${crit('Lieu', m.criteria.locationScore)}${crit('Date', m.criteria.dateScore)}</div>
    </div>
    <div class="grid grid-2" style="margin-top:16px">${side('lost', lost, m.lostItemId)}${side('found', found, m.foundItemId)}</div>
    <div class="grid grid-2" style="margin-top:16px">
      <div class="card stack">
        ${canRequest ? html`<h2>Demander la restitution</h2>
          <p class="muted small">Décrivez l'objet pour prouver qu'il est à vous (un détail que seul le propriétaire connaît) : un modérateur comparera.</p>
          <form id="request"><textarea name="proof" required minlength="10" maxlength="1000" placeholder="Ex. il y a une photo de mariage dans le portefeuille…"></textarea>
          <button class="btn btn-primary" style="margin-top:8px">Envoyer la demande</button></form>` : ''}
        ${session.isModerator() && ['PROPOSÉ', 'CONFIRMÉ'].includes(m.status) ? html`<h2>Modération</h2><div class="row">
          ${m.status === 'PROPOSÉ' ? html`<button class="btn btn-success" data-status="CONFIRMÉ">Confirmer</button>` : ''}
          <button class="btn btn-danger" data-status="REJETÉ">Rejeter</button></div>` : ''}
        <h2>Votre avis</h2>
        <p class="muted small">${stats ? `${stats.total} avis · ${stats.tauxPrecision} % positifs` : ''} — dès 3 avis, une proposition à moins de 50 % est rejetée.</p>
        ${user ? html`<div class="row"><button class="btn" data-ok="true">👍 Juste</button><button class="btn" data-ok="false">👎 Fausse</button></div>`
          : html`<a href="#/connexion">Connectez-vous pour donner votre avis</a>`}
      </div>
      <div class="card"><h2>Historique</h2><ul class="timeline">${m.history.map((h) => html`<li><b>${h.from ? `${h.from} → ` : ''}${h.to}</b>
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
    const comment = prompt(`Commentaire (${b.dataset.status})`, '');
    if (comment === null) return; // « Annuler » : rien n'est envoyé
    if (await act(b, () => api('PATCH', `/api/matches/${id}/status`, { status: b.dataset.status, comment }), `Correspondance ${b.dataset.status}`)) reload();
  }; });
  // Avis : la gateway remplace userId par l'utilisateur du token
  $$('[data-ok]', root).forEach((b) => { b.onclick = async () => {
    if (await act(b, () => api('POST', '/api/feedbacks', { matchId: id, userId: user.id, isCorrect: b.dataset.ok === 'true' }), 'Merci pour votre avis')) reload();
  }; });
}
