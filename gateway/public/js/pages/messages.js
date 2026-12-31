import { api, session } from '../api.js';
import { $, act, dateTime, html, icon, ICONS, raw, render } from '../ui.js';
import { fetchItem } from './items.js';

/**
 * Page « Messages » : discussion entre le propriétaire et la personne qui a trouvé l'objet,
 * ouverte quand un modérateur a approuvé la demande. #/messages = la liste, #/messages/:id = une conversation.
 * Pas de WebSocket : la page redemande les messages toutes les 3 s, seulement tant qu'elle est affichée.
 */
const REFRESH_MS = 3000;

// Styles de la page, chargés une seule fois
if (!document.querySelector('link[href="/css/messages.css"]')) {
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = '/css/messages.css';
  document.head.append(link);
}

/** « Je suis là » (appelée toutes les 15 s par main.js) : renvoie le nombre de messages non lus, 0 si le service est éteint */
export async function presence() {
  if (!session.user()) return 0;
  try {
    return (await api('POST', '/api/verifications/presence')).data.unread;
  } catch (e) {
    return 0;
  }
}

/** « En ligne », « En ligne il y a 5 min »… */
function seenText(other) {
  if (!other) return '';
  if (other.online) return 'En ligne';
  if (!other.lastSeenAt) return 'Pas encore connecté';
  const minutes = Math.max(1, Math.round((Date.now() - new Date(other.lastSeenAt)) / 60000));
  if (minutes < 60) return `En ligne il y a ${minutes} min`;
  if (minutes < 24 * 60) return `En ligne il y a ${Math.round(minutes / 60)} h`;
  return `Dernière connexion : ${dateTime(other.lastSeenAt)}`;
}

const time = (d) => new Date(d).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
const day = (d) => new Date(d).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });

// Titre et icône de l'objet : demandés une seule fois par annonce (elles sont publiques)
const items = new Map();
async function itemOf(conversation) {
  const id = conversation.lostItemId;
  if (!items.has(id)) {
    const item = await fetchItem('lost', id);
    // Service éteint : on ne garde pas cette réponse, le vrai titre revient tout seul au prochain essai
    if (item === undefined) return { title: 'Annonce indisponible pour le moment', category: 'Autre' };
    items.set(id, item);
  }
  return items.get(id) || { title: 'Annonce supprimée', category: 'Autre' };
}

const avatar = (item, other) => html`<span class="chat-avatar ${other && other.online ? 'online' : ''}" aria-hidden="true">${ICONS[item.category] || ICONS.Autre}</span>`;

/** Une ligne de la liste, comme dans Messenger */
function row(c, item, currentId) {
  const last = c.lastMessage;
  const unread = c._id === currentId ? 0 : c.unread; // conversation ouverte : déjà sous les yeux
  return html`<a class="chat-item ${c._id === currentId ? 'active' : ''} ${unread ? 'unread' : ''}" href="#/messages/${c._id}">
    ${avatar(item, c.other)}
    <span class="txt"><b>${item.title}</b><span class="muted small">${c.otherLabel}</span>
      <span class="small last">${last ? `${last.mine ? 'Vous : ' : ''}${last.text}` : 'Dites bonjour 👋'}</span></span>
    ${unread ? html`<span class="chat-count" title="Messages non lus">${unread}</span>` : ''}</a>`;
}

/** Les bulles : un titre par jour, l'heure sous le dernier message d'une suite, « Vu » sous mon dernier message */
function bubbles(messages) {
  if (!messages.length) return html`<div class="empty">Aucun message. Écrivez le premier.</div>`;
  const lastMine = messages.filter((m) => m.mine).at(-1);
  return messages.map((m, i) => {
    const before = messages[i - 1];
    const after = messages[i + 1];
    const newDay = !before || day(before.createdAt) !== day(m.createdAt);
    const endOfGroup = !after || after.author !== m.author || new Date(after.createdAt) - new Date(m.createdAt) > 5 * 60000;
    // html`` échappe m.text : du HTML dans un message s'affiche comme du texte
    return html`${newDay ? html`<div class="chat-day">${day(m.createdAt)}</div>` : ''}<div class="bubble ${m.mine ? 'mine' : 'theirs'}">${m.text}</div>${
      endOfGroup || m === lastMine ? html`<div class="bubble-time ${m.mine ? 'mine' : ''}">${time(m.createdAt)}${m === lastMine && m.readAt ? ' · Vu' : ''}</div>` : ''}`;
  });
}

export async function messages(root, params) {
  const id = params.id || null;
  render(root, html`<h1>Messages</h1><p class="lead">Organisez la remise de l'objet. Aucun nom, email ou téléphone n'est affiché.</p>
    <div class="chat ${id ? 'open' : ''}"><div class="card chat-list" id="chat-list"></div>
      <div class="card chat-main" id="chat-main"></div></div>`);
  const listBox = $('#chat-list', root);
  const main = $('#chat-main', root);
  let shownList = '';
  let shownMessages = '';
  let shownHead = '';

  async function refreshList() {
    const { data } = await api('GET', '/api/verifications/conversations');
    const list = await Promise.all(data.map(itemOf));
    const content = String(data.length ? html`${data.map((c, i) => row(c, list[i], id))}`
      : html`<div class="empty">Aucune conversation.<br />Elle s'ouvre quand un modérateur approuve une demande.</div>`);
    if (content !== shownList) render(listBox, raw(content)); // rien n'a changé : on ne touche pas à la page
    shownList = content;
  }

  async function refreshConversation() {
    const { data: { conversation: c, messages: all } } = await api('GET', `/api/verifications/${id}/messages`);
    const item = await itemOf(c);
    if (!$('#chat-messages', main)) buildConversation(c);

    const head = String(html`<a class="btn btn-sm chat-back" href="#/messages">← Retour</a>${avatar(item, c.other)}
      <div style="flex:1;min-width:0"><b>${item.title}</b><div class="small ${c.other && c.other.online ? 'chat-online' : 'muted'}">${
        c.myRole ? `${c.otherLabel} · ${seenText(c.other)}` : 'Lecture par la modération'}</div></div>`);
    if (head !== shownHead) render($('#chat-head', main), raw(head));
    shownHead = head;

    const content = String(html`${bubbles(all)}`);
    if (content !== shownMessages) {
      const box = $('#chat-messages', main);
      // On descend au dernier message, sauf si la personne est remontée lire les anciens
      const atBottom = !shownMessages || box.scrollHeight - box.scrollTop - box.clientHeight < 80;
      render(box, raw(content));
      if (atBottom) box.scrollTop = box.scrollHeight;
    }
    shownMessages = content;

    // L'objet vient d'être remis pendant la discussion : on retire le champ de saisie
    if (!c.canWrite && $('#chat-form', main)) closeForm(c);
    if (c.myRole && c.unread && !document.hidden) {
      await api('PATCH', `/api/verifications/${id}/messages/read`);
      window.dispatchEvent(new Event('messages-changed')); // le compteur du menu se met à jour
    }
  }

  function closeForm(c) {
    $('#chat-form', main).outerHTML = String(html`<div class="chat-closed">${c.status === 'RESTITUÉE'
      ? 'Objet remis : la conversation est terminée.' : 'Vous pouvez lire cette conversation, pas y écrire.'}</div>`);
  }

  /** Construit la conversation une seule fois : le texte en cours d'écriture n'est jamais effacé */
  function buildConversation(c) {
    render(main, html`<div class="chat-head" id="chat-head"></div>
      ${c.returnPlace ? html`<div class="chat-meeting"><b>${icon('pin')}<span>Rendez-vous : ${c.returnPlace}</span></b><div class="small">${dateTime(c.returnAt)}</div></div>` : ''}
      <div class="chat-safety">Donnez-vous rendez-vous dans un lieu public. N'envoyez ni argent ni mot de passe.</div>
      <div class="chat-messages" id="chat-messages" role="log" aria-live="polite" aria-label="Messages" tabindex="0"></div>
      <form class="chat-form" id="chat-form"><textarea name="text" rows="1" maxlength="500" required aria-label="Votre message" placeholder="Votre message…"></textarea>
        <button class="btn btn-primary">Envoyer</button></form>`);
    if (!c.canWrite) return closeForm(c);
    const form = $('#chat-form', main);
    const field = form.elements.text;
    let sending = false; // Entrée appuyée deux fois : le message ne part qu'une fois
    form.onsubmit = async (e) => {
      e.preventDefault();
      const text = field.value.trim();
      if (!text || sending) return;
      sending = true;
      const sent = await act($('button', form), () => api('POST', `/api/verifications/${id}/messages`, { text }));
      sending = false;
      if (!sent) return; // l'erreur est affichée, le texte est gardé
      field.value = '';
      const box = $('#chat-messages', main);
      await refresh();
      box.scrollTop = box.scrollHeight;
      field.focus();
    };
    // Entrée envoie, Maj + Entrée va à la ligne
    field.onkeydown = (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); form.requestSubmit(); } };
  }

  const refresh = () => Promise.all([refreshList(), id ? refreshConversation() : null]);

  if (!id) render(main, html`<div class="empty" style="margin:auto">Les messages de la conversation choisie s'affichent ici.</div>`);
  await presence();
  await refresh();

  // setTimeout (et non setInterval) : deux demandes ne se chevauchent jamais. S'arrête quand on quitte la page.
  const loop = async () => {
    if (!root.isConnected || !session.user()) return;
    if (!document.hidden) await refresh().catch(() => { /* coupure passagère : nouvel essai 3 s plus tard */ });
    setTimeout(loop, REFRESH_MS);
  };
  setTimeout(loop, REFRESH_MS);
}
