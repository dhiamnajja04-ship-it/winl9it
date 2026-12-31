import { api } from '../api.js';
import { $, html, icon, render } from '../ui.js';
import { itemCard } from './items.js';

/** Accueil : recherche, « j'ai perdu / j'ai trouvé », dernières annonces ouvertes */
export async function home(root) {
  const [lost, found, matches] = await Promise.all([
    // Un service éteint ne casse pas l'accueil : sa liste est « indisponible », le reste s'affiche
    api('GET', '/api/lost-items?status=OUVERTE&limit=4').catch(() => null),
    api('GET', '/api/found-items?status=OUVERTE&limit=4').catch(() => null),
    api('GET', '/api/matches/stats').then((r) => r.data).catch(() => null), // facultatif : la page s'affiche sans
  ]);
  const returned = matches ? matches.parStatut['RESTITUÉ'] || 0 : 0;
  const latest = (kind, title, res) => html`<div class="row section"><h2>${title}</h2><span class="muted small">${res ? res.total : ''}</span><span class="spacer"></span>
      <a href="${kind === 'lost' ? '#/perdus' : '#/retrouves'}">Tout voir</a></div>
    ${!res ? html`<div class="card empty">Ces annonces sont indisponibles pour le moment.</div>` : res.data.length ? html`<div class="cards">${res.data.map((i) => itemCard(kind, i))}</div>` : html`<div class="card empty">Aucune annonce pour le moment</div>`}`;

  render(root, html`
    <div class="hero">
      <div>
        <h1>Vous avez perdu ou trouvé un objet&nbsp;?</h1>
        <p>Publiez une annonce : WinL9it la compare à toutes les autres et vous prévient dès qu'un objet ressemble au vôtre.</p>
        <form class="find" id="search"><input name="q" type="search" aria-label="Rechercher parmi les objets retrouvés" placeholder="Clés, téléphone, portefeuille…" />
          <button class="btn btn-primary">Rechercher</button></form>
      </div>
      <img class="scene" src="/scene.svg" alt="Un objet perdu et un objet retrouvé, réunis par WinL9it" />
    </div>
    <div class="grid grid-2 gap-top">
      <a class="choice-card lost" href="#/publier?type=lost">${icon('search')}<span><b>J'ai perdu un objet</b>Décrivez-le, nous cherchons pour vous.</span></a>
      <a class="choice-card found" href="#/publier?type=found">${icon('found')}<span><b>J'ai trouvé un objet</b>Aidez-le à rentrer chez lui.</span></a>
    </div>
    ${returned ? html`<p class="returned"><b>${returned}</b> ${returned > 1 ? 'objets déjà rendus à leur propriétaire' : 'objet déjà rendu à son propriétaire'}. <a href="#/statistiques">Voir les statistiques</a></p>` : ''}
    ${latest('lost', 'Derniers objets perdus', lost)}
    ${latest('found', 'Derniers objets retrouvés', found)}
    <h2 class="section">Comment ça marche</h2>
    <ol class="steps">
      <li><b>Publier</b>L'objet perdu, ou l'objet trouvé avec un détail secret que seul son propriétaire connaît.</li>
      <li><b>Comparer</b>WinL9it compare les annonces et prévient les deux personnes.</li>
      <li><b>Prouver</b>Le propriétaire décrit un détail. Un modérateur le compare au détail secret.</li>
      <li><b>Remettre</b>Un rendez-vous est fixé dans un lieu public, et l'objet est rendu.</li>
    </ol>`);
  // Après une recherche : la liste des objets retrouvés, car c'est là qu'on cherche ce qu'on a perdu
  $('#search', root).onsubmit = (e) => {
    e.preventDefault();
    location.hash = `#/retrouves?${new URLSearchParams({ q: e.target.q.value })}`;
  };
}
