require('dotenv').config({
    path: require('path').resolve(__dirname, '../.env')
});
if (!process.env.DB_HOST || !process.env.DB_USER || !process.env.DB_PASSWORD || !process.env.DB_NAME) {
  throw new Error('Database configuration is incomplete. Set DB_HOST, DB_USER, DB_PASSWORD, and DB_NAME in .env.');
}
if (process.env.NODE_ENV === 'production' && (!process.env.SESSION_SECRET || process.env.SESSION_SECRET.length < 32)) {
  throw new Error('Set SESSION_SECRET to a random value of at least 32 characters in production.');
}
const path = require('path');
const express = require('express');
const session = require('express-session');
const MySQLStoreFactory = require('express-mysql-session');
const db = require('./config/db');
const authRoutes = require('./routes/auth');
const financeRoutes = require('./routes/finance');
const { requireAuth } = require('./middleware/auth');
const { notFound, errorHandler } = require('./middleware/errors');

const app = express();
const port = Number(process.env.PORT || 3000);
const sessionOptions = {
  host: process.env.DB_HOST,
  port: Number(process.env.DB_PORT || 3306),
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  database: process.env.DB_NAME || 'smartspend_db',
  ssl: process.env.DB_SSL === 'true' ? { rejectUnauthorized: true } : undefined,
  createDatabaseTable: false,
  schema: { tableName: 'user_sessions', columnNames: { session_id: 'session_id', expires: 'expires', data: 'data' } }
};
const MySQLStore = MySQLStoreFactory(session);
const sessionStore = new MySQLStore(sessionOptions);

app.set('trust proxy', 1);
app.use(express.json({ limit: '100kb' }));
app.use(express.urlencoded({ extended: false }));
app.use(session({
  name: 'smartspend.sid',
  secret: process.env.SESSION_SECRET || 'development-secret-change-before-deploying',
  store: sessionStore,
  resave: false,
  saveUninitialized: false,
  cookie: {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    maxAge: 1000 * 60 * 60 * 24 * 7
  }
}));

app.get('/api/health', async (req, res, next) => {
  try {
    await db.query('SELECT 1');
    res.json({ status: 'ok' });
  } catch (error) {
    next(error);
  }
});
app.use('/api/auth', authRoutes);
app.use('/api/finance', requireAuth, financeRoutes);
app.use('/api/settings', requireAuth, express.Router().put('/profile', require('./controllers/financeController').settings));
app.use('/api', notFound);
app.use(express.static(path.join(__dirname, '..', 'frontend')));
app.use(errorHandler);

app.listen(port, () => console.log(`SmartSpend listening on port ${port}`));
