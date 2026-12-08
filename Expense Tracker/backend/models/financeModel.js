const db = require('../config/db');

async function findRecords(table, clauses, params, order) {
  const [rows] = await db.execute(
    `SELECT * FROM ${table} WHERE ${clauses.join(' AND ')} ORDER BY ${order}`,
    params
  );
  return rows;
}

async function insertRecord(table, userId, data) {
  const columns = ['user_id', ...Object.keys(data)];
  const values = [userId, ...Object.values(data)];
  const [result] = await db.execute(
    `INSERT INTO ${table} (${columns.join(', ')}) VALUES (${columns.map(() => '?').join(', ')})`,
    values
  );
  return result;
}

async function updateRecord(table, id, userId, data) {
  const assignments = Object.keys(data).map(field => `${field} = ?`).join(', ');
  const [result] = await db.execute(
    `UPDATE ${table} SET ${assignments}, updated_at = CURRENT_TIMESTAMP WHERE id = ? AND user_id = ?`,
    [...Object.values(data), id, userId]
  );
  return result;
}

async function deleteRecord(table, id, userId) {
  const [result] = await db.execute(
    `DELETE FROM ${table} WHERE id = ? AND user_id = ?`,
    [id, userId]
  );
  return result;
}

async function findPayments(userId) {
  const [rows] = await db.execute(
    'SELECT p.*, l.loan_name FROM emi_payments p JOIN emi_loans l ON l.id = p.loan_id AND l.user_id = ? WHERE p.user_id = ? ORDER BY p.payment_date DESC',
    [userId, userId]
  );
  return rows;
}

module.exports = { findRecords, insertRecord, updateRecord, deleteRecord, findPayments };
