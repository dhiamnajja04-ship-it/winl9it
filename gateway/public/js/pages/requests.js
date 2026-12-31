import { api, session } from '../api.js';
import { $$, act, ask, badge, dateTime, html, icon, label, pager, progress, raw, render } from '../ui.js';
import { fetchItems } from './items.js';
import { returnState } from './matches.js';

/** Historique d'une demande (entité VerificationStatus) */
async function history(id) {
  const { data } = await api('GET', `/api/verifications/${id}/history`);
  return html`<ul class="timeline">${data.map((h) => html`<li><b>${label(h.to)}</b>
    <span class="muted small">${dateTime(h.createdAt)}${['MODERATOR', 'ADMIN'].includes(h.role) ? ' · par un modérateur' : ''}</span><br /><span class="small">${h.comment || ''}</span></li>`)}</ul>`;
}

// Lieux publics proposés pour la remise (le modérateur peut en écrire un autre)
const RETURN_PLACES = ['Accueil d\'ESPRIT, El Ghazela', 'Bibliothèque d\'ESPRIT', 'Poste de sécurité du campus'];

/** Demain à 10 h, au format d'un champ datetime-local (heure locale, sans fuseau) */
function tomorrow() {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  const two = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}T10:00`;
}

/**
 * Demandes de restitution.
 * USER : ses demandes (modifier la preuve ou supprimer tant qu'elle est EN_ATTENTE).
 * MODERATOR / ADMIN : file de modération ; la preuve est affichée à côté du DÉTAIL SECRET de l'objet retrouvé.
 */
export async function requests(root, params, status = session.isModerator() ? 'EN_ATTENTE' : '', page = 1) {
  const moderator = session.isModerator();
  const query = new URLSearchParams({ ...(status ? { status } : {}), page, limit: 10 });
  const res = await api('GET', `/api/verifications?${query}`);
  // Les deux annonces de chaque demande (le détail secret n'est renvoyé qu'au modérateur et à l'auteur de l'annonce)
  const [lost, found] = await Promise.all([fetchItems('lost', res.data.map((r) => r.lostItemId)), fetchItems('found', res.data.map((r) => r.foundItemId))]);

  const card = (r) => {
    const lostItem = lost.get(r.lostItemId);
    const foundItem = found.get(r.foundItemId);
    const state = returnState(null, r);
    return html`<div class="card stack">
    <div class="row"><h2>${lostItem ? lostItem.title : 'Annonce supprimée'}</h2>${badge(r.status)}<span class="spacer"></span>
      <a class="btn btn-sm" href="#/correspondance/${r.matchId}">Voir la correspondance</a></div>
    <p class="muted small">Demande du ${dateTime(r.createdAt)}${foundItem ? html` · objet retrouvé : ${foundItem.title}` : ''}</p>
    ${moderator ? '' : html`${progress(state.done, state.refused)}<p>${state.next}</p>`}
    ${r.returnPlace ? html`<div class="meeting"><b>Rendez-vous</b><div class="facts"><span>${icon('pin')}${r.returnPlace}</span><span>${icon('calendar')}${dateTime(r.returnAt)}</span></div></div>` : ''}
    <div class="grid grid-2">
      <div><label ${moderator ? '' : raw(`for="proof-${r._id}"`)}>${moderator ? 'Preuve du demandeur' : 'Votre preuve'}</label>
        ${r.status === 'EN_ATTENTE' && !moderator ? html`<textarea id="proof-${r._id}" data-proof="${r._id}" maxlength="1000">${r.proof}</textarea>` : html`<p>${r.proof}</p>`}</div>
      ${moderator ? html`<div><label>Détail secret de l'objet retrouvé</label>
        <div class="secret">${icon('lock')}<div>${foundItem ? foundItem.secretDetail || 'Détail secret non disponible' : 'Annonce de l\'objet retrouvé introuvable'}</div></div></div>` : ''}
    </div>
    ${r.decisionComment ? html`<div class="muted small">Commentaire du modérateur : ${r.decisionComment}</div>` : ''}
    ${moderator && r.status === 'EN_ATTENTE' ? html`<form class="decision" data-form="${r._id}">
      <div class="fields">
        <div class="field"><label for="place-${r._id}">Lieu du rendez-vous</label><input id="place-${r._id}" name="returnPlace" list="return-places" minlength="3" maxlength="100" value="${RETURN_PLACES[0]}" /></div>
        <div class="field"><label for="at-${r._id}">Date et heure</label><input id="at-${r._id}" name="returnAt" type="datetime-local" value="${tomorrow()}" /></div>
        <div class="field"><label for="comment-${r._id}">Commentaire (obligatoire pour refuser)</label><input id="comment-${r._id}" name="comment" maxlength="300" /></div>
      </div>
      <div class="row"><button type="button" class="btn btn-success" data-decide="APPROUVÉE" data-id="${r._id}">Approuver et fixer le rendez-vous</button>
        <button type="button" class="btn btn-danger" data-decide="REFUSÉE" data-id="${r._id}">Refuser</button></div></form>` : ''}
    <div class="row">
      ${!moderator && r.status === 'EN_ATTENTE' ? html`<button class="btn btn-sm" data-save="${r._id}">Enregistrer la preuve</button>
        <button class="btn btn-sm btn-danger" data-delete="${r._id}">Supprimer</button>` : ''}
      ${!moderator && r.status === 'APPROUVÉE' ? html`<a class="btn btn-sm btn-primary" href="#/messages/${r._id}">${icon('chat')}Écrire un message</a>` : ''}
      ${moderator && r.status === 'APPROUVÉE' ? html`<button class="btn btn-sm btn-primary" data-decide="RESTITUÉE" data-id="${r._id}">Objet remis</button>` : ''}
      <span class="spacer"></span><button class="btn btn-sm" data-history="${r._id}">Historique</button>
    </div>
    <div data-history-box="${r._id}"></div></div>`;
  };

  const empty = !moderator ? html`<p>Vous n'avez pas encore fait de demande.</p><a class="btn" href="#/correspondances">Voir mes correspondances</a>`
    : status === 'EN_ATTENTE' ? 'Aucune demande à traiter pour le moment.' : 'Aucune demande dans cette liste.';
  const tabs = moderator ? ['EN_ATTENTE', 'APPROUVÉE', 'REFUSÉE', 'RESTITUÉE', ''] : [];
  render(root, html`<h1>${moderator ? 'Demandes de restitution' : 'Mes demandes de restitution'}</h1>
    <p class="lead">${moderator ? 'Comparez la preuve au détail secret, puis approuvez ou refusez.'
      : 'Pour faire une demande, ouvrez une correspondance de votre objet perdu.'}</p>
    ${tabs.length ? html`<div class="tabs">${tabs.map((s) => html`<button class="btn btn-sm ${s === status ? 'active' : ''}" aria-pressed="${s === status}" data-tab="${s}">${s ? label(s) : 'Toutes'}</button>`)}</div>` : ''}
    <datalist id="return-places">${RETURN_PLACES.map((p) => html`<option value="${p}"></option>`)}</datalist>
    ${res.data.length ? html`<div class="stack">${res.data.map(card)}</div>` : html`<div class="card empty">${empty}</div>`}`);
  root.append(pager(res.page, res.pages, (p) => requests(root, params, status, p)));

  const reload = () => requests(root, params, status, page);
  $$('[data-tab]', root).forEach((b) => { b.onclick = () => requests(root, params, b.dataset.tab, 1); });
  $$('[data-history]', root).forEach((b) => { b.onclick = async () => {
    const box = root.querySelector(`[data-history-box="${b.dataset.history}"]`);
    const content = await act(b, () => history(b.dataset.history));
    if (content) render(box, content);
  }; });
  $$('[data-save]', root).forEach((b) => { b.onclick = async () => {
    const proof = root.querySelector(`[data-proof="${b.dataset.save}"]`).value;
    if (await act(b, () => api('PUT', `/api/verifications/${b.dataset.save}`, { proof }), 'Preuve enregistrée')) reload();
  }; });
  $$('[data-delete]', root).forEach((b) => { b.onclick = async () => {
    if (await ask({ title: 'Supprimer cette demande ?', ok: 'Supprimer', danger: true }) !== null
      && await act(b, () => api('DELETE', `/api/verifications/${b.dataset.delete}`), 'Demande supprimée')) reload();
  }; });
  $$('[data-decide]', root).forEach((b) => { b.onclick = async () => {
    const decision = b.dataset.decide;
    const body = { status: decision };
    const form = root.querySelector(`[data-form="${b.dataset.id}"]`); // présent seulement sur une demande en attente
    if (form) {
      body.comment = form.comment.value.trim();
      // Refuser : une raison. Approuver : un lieu et une date à venir
      form.comment.required = decision === 'REFUSÉE';
      form.comment.minLength = decision === 'REFUSÉE' ? 3 : 0;
      form.returnPlace.required = form.returnAt.required = decision === 'APPROUVÉE';
      form.returnAt.setCustomValidity(decision === 'APPROUVÉE' && new Date(form.returnAt.value) <= new Date() ? 'Choisissez une date à venir' : '');
      if (!form.reportValidity()) return;
      if (decision === 'APPROUVÉE') {
        body.returnPlace = form.returnPlace.value.trim();
        body.returnAt = new Date(form.returnAt.value).toISOString(); // avec le fuseau, sinon l'heure serait fausse
      }
    }
    if (await act(b, () => api('PATCH', `/api/verifications/${b.dataset.id}/status`, body), `Demande : ${label(decision)}`)) reload();
  }; });
}
