import { api, session } from '../api.js';
import { html, render } from '../ui.js';
import { itemCard } from './items.js';

/** Accueil : présentation, dernières annonces ouvertes */
export async function home(root) {
  const user = session.user();
  const [lost, found] = await Promise.all([
    api('GET', '/api/lost-items?status=OUVERTE&limit=4'),
    api('GET', '/api/found-items?status=OUVERTE&limit=4'),
  ]);
  render(root, html`
    <div class="card hero">
      <h1>Vous avez perdu ou trouvé un objet ?</h1>
      <p>Publiez une annonce : WinL9it compare automatiquement les objets perdus et retrouvés (catégorie, description,
        lieu, date) et vous prévient dès qu'une correspondance est trouvée.</p>
      <div class="row">
        <a class="btn" href="#/publier">${user ? 'Publier une annonce' : 'Commencer'}</a>
        <a class="btn" href="#/perdus">Voir les objets perdus</a>
        <a class="btn" href="#/retrouves">Voir les objets retrouvés</a>
      </div>
    </div>
    <div class="grid grid-2" style="margin-top:20px">
      <section class="stack"><h2>Derniers objets perdus <span class="muted small">(${lost.total})</span></h2>
        ${lost.data.length ? html`<div class="grid grid-items">${lost.data.map((i) => itemCard('lost', i))}</div>` : html`<div class="card empty">Aucune annonce pour le moment</div>`}</section>
      <section class="stack"><h2>Derniers objets retrouvés <span class="muted small">(${found.total})</span></h2>
        ${found.data.length ? html`<div class="grid grid-items">${found.data.map((i) => itemCard('found', i))}</div>` : html`<div class="card empty">Aucune annonce pour le moment</div>`}</section>
    </div>
    <div class="card" style="margin-top:20px">
      <h2>Comment ça marche</h2>
      <div class="steps">
        <div><b>Publier</b><p class="muted small">L'objet perdu, ou l'objet trouvé avec un détail secret que seul son propriétaire connaît.</p></div>
        <div><b>Correspondance</b><p class="muted small">Le Matching Service compare les annonces et prévient les deux personnes.</p></div>
        <div><b>Demande</b><p class="muted small">Le propriétaire demande la restitution et décrit l'objet (preuve).</p></div>
        <div><b>Vérification</b><p class="muted small">Un modérateur compare la preuve au détail secret, puis l'objet est remis.</p></div>
      </div>
    </div>`);
}
