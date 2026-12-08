const crypto = require('crypto');
const bcrypt = require('bcrypt');
const nodemailer = require('nodemailer');
const db = require('../config/db');

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

async function register(req, res, next) {
  try {
    const name = String(req.body.name || '').trim();
    const email = String(req.body.email || '').trim().toLowerCase();
    const password = String(req.body.password || '');
    if (name.length < 2 || name.length > 100) return res.status(400).json({ error: 'Name must be between 2 and 100 characters.' });
    if (!emailPattern.test(email) || email.length > 190) return res.status(400).json({ error: 'Enter a valid email address.' });
    if (password.length < 8 || Buffer.byteLength(password, 'utf8') > 72) return res.status(400).json({ error: 'Password must be at least 8 characters and no more than 72 bytes.' });

    const [existing] = await db.execute('SELECT id FROM users WHERE email = ?', [email]);
    if (existing.length) return res.status(409).json({ error: 'An account with this email already exists.' });
    const passwordHash = await bcrypt.hash(password, 12);
    const [result] = await db.execute('INSERT INTO users (name, email, password_hash) VALUES (?, ?, ?)', [name, email, passwordHash]);
    await new Promise((resolve, reject) => req.session.regenerate(error => error ? reject(error) : resolve()));
    req.session.userId = result.insertId;
    req.session.userName = name;
    res.status(201).json({ user: { id: result.insertId, name, email } });
  } catch (error) {
    if (error.code === 'ER_DUP_ENTRY') return res.status(409).json({ error: 'An account with this email already exists.' });
    next(error);
  }
}

async function login(req, res, next) {
  try {
    const email = String(req.body.email || '').trim().toLowerCase();
    const password = String(req.body.password || '');
    if (!emailPattern.test(email) || !password) return res.status(400).json({ error: 'Enter your email and password.' });
    const [rows] = await db.execute('SELECT id, name, email, password_hash FROM users WHERE email = ?', [email]);
    if (!rows.length || !(await bcrypt.compare(password, rows[0].password_hash))) {
      return res.status(401).json({ error: 'Email or password is incorrect.' });
    }
    await new Promise((resolve, reject) => req.session.regenerate(error => error ? reject(error) : resolve()));
    req.session.userId = rows[0].id;
    req.session.userName = rows[0].name;
    res.json({ user: { id: rows[0].id, name: rows[0].name, email: rows[0].email } });
  } catch (error) {
    next(error);
  }
}

function me(req, res) {
  if (!req.session.userId) return res.status(401).json({ error: 'Not signed in.' });
  res.json({ user: { id: req.session.userId, name: req.session.userName } });
}

function logout(req, res, next) {
  req.session.destroy(error => {
    if (error) return next(error);
    res.clearCookie('smartspend.sid');
    res.json({ message: 'Signed out.' });
  });
}

async function forgotPassword(req, res, next) {
  try {
    const email = String(req.body.email || '').trim().toLowerCase();
    if (!emailPattern.test(email)) return res.status(400).json({ error: 'Enter a valid email address.' });
    if (!process.env.SMTP_HOST || !process.env.SMTP_USER || !process.env.SMTP_PASSWORD) {
      return res.status(503).json({ error: 'Password recovery email is not configured yet. Ask your administrator for help.' });
    }
    const [users] = await db.execute('SELECT id FROM users WHERE email = ?', [email]);
    if (users.length) {
      const token = crypto.randomBytes(32).toString('hex');
      const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
      await db.execute('DELETE FROM password_resets WHERE user_id = ?', [users[0].id]);
      await db.execute('INSERT INTO password_resets (user_id, token_hash, expires_at) VALUES (?, ?, DATE_ADD(NOW(), INTERVAL 1 HOUR))', [users[0].id, tokenHash]);
      const baseUrl = process.env.APP_URL || `${req.protocol}://${req.get('host')}`;
      const transporter = nodemailer.createTransport({
        host: process.env.SMTP_HOST,
        port: Number(process.env.SMTP_PORT || 587),
        secure: process.env.SMTP_SECURE === 'true',
        auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASSWORD }
      });
      await transporter.sendMail({
        from: process.env.SMTP_FROM || process.env.SMTP_USER,
        to: email,
        subject: 'Reset your SmartSpend password',
        text: `Use this link within one hour to reset your password: ${baseUrl}/reset-password.html?token=${token}`
      });
    }
    res.json({ message: 'If an account exists for that email, password reset instructions have been sent.' });
  } catch (error) {
    next(error);
  }
}

async function resetPassword(req, res, next) {
  try {
    const token = String(req.body.token || '');
    const password = String(req.body.password || '');
    if (!/^[a-f0-9]{64}$/i.test(token)) return res.status(400).json({ error: 'This reset link is invalid or expired.' });
    if (password.length < 8 || Buffer.byteLength(password, 'utf8') > 72) return res.status(400).json({ error: 'Password must be at least 8 characters and no more than 72 bytes.' });
    const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
    const [rows] = await db.execute('SELECT user_id FROM password_resets WHERE token_hash = ? AND expires_at > NOW()', [tokenHash]);
    if (!rows.length) return res.status(400).json({ error: 'This reset link is invalid or expired.' });
    const hash = await bcrypt.hash(password, 12);
    const connection = await db.getConnection();
    try {
      await connection.beginTransaction();
      await connection.execute('UPDATE users SET password_hash = ? WHERE id = ?', [hash, rows[0].user_id]);
      await connection.execute('DELETE FROM password_resets WHERE user_id = ?', [rows[0].user_id]);
      await connection.commit();
    } catch (error) {
      await connection.rollback();
      throw error;
    } finally {
      connection.release();
    }
    res.json({ message: 'Password updated. You can now sign in.' });
  } catch (error) {
    next(error);
  }
}

module.exports = { register, login, me, logout, forgotPassword, resetPassword };
