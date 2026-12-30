/**
 * Crée le premier administrateur, ou donne le rôle ADMIN à un compte qui existe déjà.
 * (Une inscription crée toujours un USER : c'est le seul moyen d'avoir un premier ADMIN.)
 *
 *   npm run create-admin -- <email> <motDePasse> [nom]
 *   npm run create-admin                       → ADMIN_EMAIL / ADMIN_PASSWORD / ADMIN_NAME du .env
 *   Docker : docker compose exec user-service npm run create-admin -- <email> <motDePasse> "Nom"
 */
require('dotenv').config();
const mongoose = require('mongoose');
const connectDB = require('../src/config/db');
const User = require('../src/models/User');
const { ensureSystemRoles } = require('../src/utils/roles');
const { passwordError } = require('../src/utils/password');

const [
  email = process.env.ADMIN_EMAIL,
  password = process.env.ADMIN_PASSWORD,
  name = process.env.ADMIN_NAME || 'Administrateur',
] = process.argv.slice(2);

async function main() {
  if (!email || !password) {
    console.error('Usage : npm run create-admin -- <email> <motDePasse> [nom]  (ou ADMIN_EMAIL / ADMIN_PASSWORD dans .env)');
    process.exit(1);
  }
  const error = passwordError(password);
  if (error) {
    console.error(`❌ ${error}`);
    process.exit(1);
  }

  await connectDB();
  await ensureSystemRoles();
  let user = await User.findOne({ email: email.trim().toLowerCase() });
  if (user) {
    user.role = 'ADMIN';
    user.active = true;
    user.password = password; // haché par le modèle
    await user.save();
    console.log(`✅ ${user.email} est maintenant ADMIN (mot de passe remplacé)`);
  } else {
    user = await User.create({ name, email, password, role: 'ADMIN' });
    console.log(`✅ Administrateur créé : ${user.email}`);
  }
  await mongoose.disconnect();
}

main().catch(async (err) => {
  console.error('❌', err.message);
  await mongoose.disconnect();
  process.exit(1);
});
