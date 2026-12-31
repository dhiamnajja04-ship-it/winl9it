const mongoose = require('mongoose');

// Chaque microservice possède sa propre base (propriété des données - slide 8)
async function connectDB() {
  const uri = process.env.MONGO_URI || 'mongodb://localhost:27017/winl9it_verification_db';
  // Si la base ne répond pas, on abandonne après 5 s (30 s par défaut) : la requête reçoit un 503
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 5000 });
  console.log(`✅ MongoDB connecté : ${mongoose.connection.name}`);
}

module.exports = connectDB;
