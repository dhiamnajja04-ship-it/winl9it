/**
 * Règle du mot de passe (vérifiée AVANT le hash : une fois haché, on ne peut plus mesurer sa longueur).
 * 72 caractères maximum : bcrypt ignore tout ce qui dépasse.
 * Renvoie un message d'erreur, ou null si le mot de passe est accepté.
 */
function passwordError(password) {
  if (typeof password !== 'string') return 'Le mot de passe est obligatoire (texte)';
  if (password.length < 8) return 'Mot de passe : 8 caractères minimum';
  if (password.length > 72) return 'Mot de passe : 72 caractères maximum';
  if (!/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) return 'Mot de passe : au moins une lettre et un chiffre';
  return null;
}

module.exports = { passwordError };
