const express = require('express');
const { register, login } = require('../controllers/auth.controller');

// Routes publiques : la gateway les laisse passer sans token
const router = express.Router();

router.post('/register', register);
router.post('/login', login);

module.exports = router;
