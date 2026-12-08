const db = require('../config/db');
const financeModel = require('../models/financeModel');

const categories = {
  income: ['Monthly Salary', 'Part-time Income', 'Freelancing', 'Business Income', 'Investment Returns', 'Other Income'],
  expenses: ['Food', 'Transportation', 'Shopping', 'Education', 'Healthcare', 'Electricity', 'Rent', 'Entertainment', 'Groceries', 'Travel', 'Other Expenses'],
  budgets: ['Food', 'Transportation', 'Shopping', 'Education', 'Healthcare', 'Electricity', 'Rent', 'Entertainment', 'Groceries', 'Travel', 'Other Expenses']
};
const resources = {
  income: { table: 'income', fields: ['category', 'source', 'amount', 'date', 'description'], required: ['category', 'source', 'amount', 'date'] },
  expenses: { table: 'expenses', fields: ['category', 'description', 'amount', 'date', 'payment_method'], required: ['category', 'amount', 'date'] },
  budgets: { table: 'budgets', fields: ['category', 'amount', 'month'], required: ['category', 'amount', 'month'] },
  savings: { table: 'savings_goals', fields: ['name', 'goal_type', 'target_amount', 'current_amount', 'target_date'], required: ['name', 'goal_type', 'target_amount'] },
  loans: { table: 'emi_loans', fields: ['loan_name', 'total_amount', 'remaining_balance', 'monthly_emi', 'interest_rate', 'start_date', 'end_date', 'next_payment_date'], required: ['loan_name', 'total_amount', 'remaining_balance', 'monthly_emi', 'start_date'] }
};

function badRequest(message) {
  const error = new Error(message);
  error.status = 400;
  return error;
}

function validMoney(value, positive) {
  const text = String(value);
  return /^\d+(?:\.\d{1,2})?$/.test(text) &&
    Number.isFinite(Number(value)) &&
    Number(value) <= 99999999999.99 &&
    (positive ? Number(value) > 0 : Number(value) >= 0);
}

function validDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

function moneyToCents(value) {
  const match = /^(-?)(\d+)(?:\.(\d{1,2}))?$/.exec(String(value));
  if (!match) throw new Error('Database returned an invalid decimal amount.');
  const cents = BigInt(match[2]) * 100n + BigInt((match[3] || '').padEnd(2, '0'));
  return match[1] ? -cents : cents;
}

function centsToMoney(cents) {
  const absolute = cents < 0n ? -cents : cents;
  const value = `${absolute / 100n}.${String(absolute % 100n).padStart(2, '0')}`;
  return Number(cents < 0n ? `-${value}` : value);
}

function validate(resource, body) {
  const config = resources[resource];
  if (!config) throw badRequest('Unknown record type.');
  const data = {};
  for (const field of config.fields) {
    if (body[field] !== undefined) data[field] = typeof body[field] === 'string' ? body[field].trim() : body[field];
  }
  for (const field of Object.keys(data)) {
    if (data[field] === '' && !config.required.includes(field)) {
      data[field] = field === 'interest_rate' ? 0 : null;
    }
  }
  for (const field of config.required) {
    if (data[field] === undefined || data[field] === '') throw badRequest(`${field.replace(/_/g, ' ')} is required.`);
  }
  if (data.amount !== undefined && !validMoney(data.amount, true)) throw badRequest('Amount must be a positive value with up to 2 decimal places.');
  for (const field of ['total_amount', 'remaining_balance', 'monthly_emi', 'target_amount', 'current_amount']) {
    const mustBePositive = ['total_amount', 'monthly_emi', 'target_amount'].includes(field);
    if (data[field] !== undefined && data[field] !== null && !validMoney(data[field], mustBePositive)) {
      throw badRequest(`${field.replace(/_/g, ' ')} must be ${mustBePositive ? 'positive' : 'non-negative'} with up to 2 decimal places.`);
    }
  }
  if (data.interest_rate !== undefined && (!validMoney(data.interest_rate, false) || Number(data.interest_rate) > 100)) throw badRequest('Interest rate must be between 0 and 100, with up to 2 decimal places.');
  for (const field of ['name', 'source', 'description', 'payment_method', 'loan_name']) {
    if (data[field] !== undefined && String(data[field]).length > ({ name: 120, source: 120, description: 500, payment_method: 50, loan_name: 120 })[field]) {
      throw badRequest(`${field.replace(/_/g, ' ')} is too long.`);
    }
  }
  if (data.total_amount !== undefined && data.remaining_balance !== undefined && Number(data.remaining_balance) > Number(data.total_amount)) {
    throw badRequest('Remaining balance cannot be greater than the original loan amount.');
  }
  if (categories[resource] && data.category && !categories[resource].includes(data.category)) throw badRequest('Choose a valid category.');
  if (resource === 'savings' && !['monthly', 'emergency'].includes(data.goal_type)) throw badRequest('Choose a valid savings goal type.');
  for (const field of ['date', 'start_date', 'end_date', 'next_payment_date', 'target_date']) {
    if (data[field] && !validDate(data[field])) throw badRequest('Enter a valid date.');
  }
  if (data.month && (!/^\d{4}-(0[1-9]|1[0-2])$/.test(data.month))) throw badRequest('Choose a valid budget month.');
  return data;
}

function resourceConfig(resource) {
  const config = resources[resource];
  if (!config) throw badRequest('Unknown record type.');
  return config;
}

async function list(req, res, next) {
  try {
    const resource = req.params.resource;
    const config = resourceConfig(resource);
    const clauses = ['user_id = ?'];
    const params = [req.session.userId];
    if (req.query.search && ['income', 'expenses'].includes(resource)) {
      clauses.push('(category LIKE ? OR description LIKE ? OR ' + (resource === 'income' ? 'source' : 'payment_method') + ' LIKE ?)');
      const term = `%${String(req.query.search).slice(0, 100)}%`;
      params.push(term, term, term);
    }
    if (req.query.month && ['income', 'expenses'].includes(resource) && /^\d{4}-\d{2}$/.test(req.query.month)) {
      clauses.push("DATE_FORMAT(date, '%Y-%m') = ?");
      params.push(req.query.month);
    }
    if (resource === 'budgets') {
      clauses.push('month = ?');
      params.push(/^\d{4}-\d{2}$/.test(req.query.month || '') ? req.query.month : new Date().toISOString().slice(0, 7));
    }
    const order = resource === 'budgets' ? 'category ASC' :
      ['income', 'expenses'].includes(resource) ? 'date DESC, created_at DESC' :
        resource === 'loans' ? 'next_payment_date ASC' : 'updated_at DESC';
    const rows = await financeModel.findRecords(config.table, clauses, params, order);
    res.json({ records: rows });
  } catch (error) {
    next(error);
  }
}

async function create(req, res, next) {
  try {
    const config = resourceConfig(req.params.resource);
    const data = validate(req.params.resource, req.body);
    if (req.params.resource === 'budgets') {
      const [result] = await db.execute(
        'INSERT INTO budgets (user_id, category, amount, month) VALUES (?, ?, ?, ?) ON DUPLICATE KEY UPDATE amount = VALUES(amount), updated_at = CURRENT_TIMESTAMP',
        [req.session.userId, data.category, Number(data.amount), data.month]
      );
      return res.status(201).json({ id: result.insertId, message: 'Budget saved.' });
    }
    const result = await financeModel.insertRecord(config.table, req.session.userId, data);
    res.status(201).json({ id: result.insertId, message: 'Record added.' });
  } catch (error) {
    next(error);
  }
}

async function update(req, res, next) {
  try {
    const resource = req.params.resource;
    const config = resourceConfig(resource);
    const data = validate(resource, req.body);
    if (!Object.keys(data).length) throw badRequest('Provide at least one field to update.');
    const result = await financeModel.updateRecord(config.table, req.params.id, req.session.userId, data);
    if (!result.affectedRows) return res.status(404).json({ error: 'Record not found.' });
    res.json({ message: 'Record updated.' });
  } catch (error) {
    next(error);
  }
}

async function remove(req, res, next) {
  try {
    const config = resourceConfig(req.params.resource);
    const result = await financeModel.deleteRecord(config.table, req.params.id, req.session.userId);
    if (!result.affectedRows) return res.status(404).json({ error: 'Record not found.' });
    res.json({ message: 'Record deleted.' });
  } catch (error) {
    next(error);
  }
}

async function listPayments(req, res, next) {
  try {
    const rows = await financeModel.findPayments(req.session.userId);
    res.json({ records: rows });
  } catch (error) {
    next(error);
  }
}

async function createPayment(req, res, next) {
  const loanId = Number(req.body.loan_id);
  const amount = Number(req.body.amount);
  const paymentDate = String(req.body.payment_date || '');
  if (!Number.isInteger(loanId) || loanId < 1 || !validMoney(req.body.amount, true) || !validDate(paymentDate)) {
    return res.status(400).json({ error: 'Choose a loan and enter a valid amount and payment date.' });
  }
  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();
    const [loans] = await connection.execute('SELECT id, remaining_balance FROM emi_loans WHERE id = ? AND user_id = ? FOR UPDATE', [loanId, req.session.userId]);
    if (!loans.length) {
      await connection.rollback();
      return res.status(404).json({ error: 'Loan not found.' });
    }
    if (amount > Number(loans[0].remaining_balance)) {
      await connection.rollback();
      return res.status(400).json({ error: 'Payment cannot exceed the remaining loan balance.' });
    }
    await connection.execute('INSERT INTO emi_payments (user_id, loan_id, amount, payment_date, status) VALUES (?, ?, ?, ?, "paid")', [req.session.userId, loanId, amount, paymentDate]);
    await connection.execute('UPDATE emi_loans SET remaining_balance = remaining_balance - ?, next_payment_date = DATE_ADD(?, INTERVAL 1 MONTH) WHERE id = ? AND user_id = ?', [amount, paymentDate, loanId, req.session.userId]);
    await connection.commit();
    res.status(201).json({ message: 'EMI payment recorded.' });
  } catch (error) {
    await connection.rollback();
    next(error);
  } finally {
    connection.release();
  }
}

async function dashboard(req, res, next) {
  try {
    const range = String(req.query.range || 'month');
    const ranges = {
      day: ['CURDATE()', 'CURDATE()'],
      week: ['DATE_SUB(CURDATE(), INTERVAL 6 DAY)', 'CURDATE()'],
      month: ['DATE_FORMAT(CURDATE(), "%Y-%m-01")', 'CURDATE()'],
      year: ['DATE_FORMAT(CURDATE(), "%Y-01-01")', 'CURDATE()']
    };
    if (!ranges[range]) return res.status(400).json({ error: 'Choose a valid date range.' });
    const [totals] = await db.execute(
      `SELECT
        (SELECT COALESCE(SUM(amount),0) FROM income WHERE user_id = ? AND date BETWEEN ${ranges[range][0]} AND ${ranges[range][1]}) AS income,
        (SELECT COALESCE(SUM(amount),0) FROM expenses WHERE user_id = ? AND date BETWEEN ${ranges[range][0]} AND ${ranges[range][1]}) AS expenses,
        (SELECT COALESCE(SUM(amount),0) FROM emi_payments WHERE user_id = ? AND status = 'paid' AND payment_date BETWEEN ${ranges[range][0]} AND ${ranges[range][1]}) AS emi`,
      [req.session.userId, req.session.userId, req.session.userId]
    );
    const [recent] = await db.execute(
      `SELECT id, category, description AS title, amount, date, 'expense' AS type FROM expenses WHERE user_id = ?
       UNION ALL SELECT id, category, source AS title, amount, date, 'income' AS type FROM income WHERE user_id = ?
       ORDER BY date DESC LIMIT 8`,
      [req.session.userId, req.session.userId]
    );
    const [monthly] = await db.execute(
      `SELECT months.month,
        COALESCE((SELECT SUM(i.amount) FROM income i WHERE i.user_id = ? AND DATE_FORMAT(i.date, '%Y-%m') = months.month),0) AS income,
        COALESCE((SELECT SUM(e.amount) FROM expenses e WHERE e.user_id = ? AND DATE_FORMAT(e.date, '%Y-%m') = months.month),0) AS expenses,
        COALESCE((SELECT SUM(p.amount) FROM emi_payments p WHERE p.user_id = ? AND p.status = 'paid' AND DATE_FORMAT(p.payment_date, '%Y-%m') = months.month),0) AS emi
       FROM (
         SELECT DATE_FORMAT(DATE_SUB(CURDATE(), INTERVAL 5 MONTH), '%Y-%m') AS month UNION ALL
         SELECT DATE_FORMAT(DATE_SUB(CURDATE(), INTERVAL 4 MONTH), '%Y-%m') UNION ALL
         SELECT DATE_FORMAT(DATE_SUB(CURDATE(), INTERVAL 3 MONTH), '%Y-%m') UNION ALL
         SELECT DATE_FORMAT(DATE_SUB(CURDATE(), INTERVAL 2 MONTH), '%Y-%m') UNION ALL
         SELECT DATE_FORMAT(DATE_SUB(CURDATE(), INTERVAL 1 MONTH), '%Y-%m') UNION ALL
         SELECT DATE_FORMAT(CURDATE(), '%Y-%m')
       ) months ORDER BY months.month`,
      [req.session.userId, req.session.userId, req.session.userId]
    );
    const [categoriesResult] = await db.execute(
      `SELECT category, SUM(amount) AS amount FROM expenses WHERE user_id = ? AND date >= DATE_FORMAT(CURDATE(), '%Y-%m-01') GROUP BY category ORDER BY amount DESC`,
      [req.session.userId]
    );
    const incomeCents = moneyToCents(totals[0].income);
    const expensesCents = moneyToCents(totals[0].expenses);
    const emiCents = moneyToCents(totals[0].emi);
    const savingsCents = incomeCents - expensesCents - emiCents;
    const income = centsToMoney(incomeCents);
    const expenses = centsToMoney(expensesCents);
    const emi = centsToMoney(emiCents);
    const savings = centsToMoney(savingsCents);
    const monthlyWithSavings = monthly.map(row => ({
      ...row,
      savings: centsToMoney(moneyToCents(row.income) - moneyToCents(row.expenses) - moneyToCents(row.emi))
    }));
    res.json({
      range,
      totals: { income, expenses, emi, savings, balance: savings, savingsPercentage: incomeCents > 0n ? Number(savingsCents * 10000n / incomeCents) / 100 : 0 },
      recent,
      monthly: monthlyWithSavings,
      categories: categoriesResult
    });
  } catch (error) {
    next(error);
  }
}

async function suggestions(req, res, next) {
  try {
    const [current] = await db.execute(
      `SELECT category, SUM(amount) AS amount FROM expenses
       WHERE user_id = ? AND date >= DATE_FORMAT(CURDATE(), '%Y-%m-01') GROUP BY category`,
      [req.session.userId]
    );
    const [previous] = await db.execute(
      `SELECT category, SUM(amount) AS amount FROM expenses
       WHERE user_id = ? AND date >= DATE_FORMAT(DATE_SUB(CURDATE(), INTERVAL 1 MONTH), '%Y-%m-01')
       AND date <= DATE_SUB(CURDATE(), INTERVAL 1 MONTH) GROUP BY category`,
      [req.session.userId]
    );
    const [totals] = await db.execute(
      `SELECT
       (SELECT COALESCE(SUM(amount),0) FROM income WHERE user_id = ? AND date >= DATE_FORMAT(CURDATE(), '%Y-%m-01')) income,
       (SELECT COALESCE(SUM(amount),0) FROM expenses WHERE user_id = ? AND date >= DATE_FORMAT(CURDATE(), '%Y-%m-01')) expenses,
       (SELECT COALESCE(SUM(amount),0) FROM emi_payments WHERE user_id = ? AND status = 'paid' AND payment_date >= DATE_FORMAT(CURDATE(), '%Y-%m-01')) emi`,
      [req.session.userId, req.session.userId, req.session.userId]
    );
    const [budgets] = await db.execute(
      `SELECT b.category, b.amount AS budget, COALESCE(SUM(e.amount),0) AS spent
       FROM budgets b LEFT JOIN expenses e ON e.user_id = b.user_id AND e.category = b.category AND DATE_FORMAT(e.date, '%Y-%m') = b.month
       WHERE b.user_id = ? AND b.month = DATE_FORMAT(CURDATE(), '%Y-%m') GROUP BY b.id`,
      [req.session.userId]
    );
    const incomeCents = moneyToCents(totals[0].income);
    const expenseCents = moneyToCents(totals[0].expenses);
    const emiCents = moneyToCents(totals[0].emi);
    const income = centsToMoney(incomeCents);
    const expenseTotal = centsToMoney(expenseCents);
    const emi = centsToMoney(emiCents);
    const savings = centsToMoney(incomeCents - expenseCents - emiCents);
    const suggestionsList = [];
    if (income > 0 && savings < 0) suggestionsList.push({ kind: 'warning', title: 'Spending is above income', detail: 'Your expenses and EMI payments exceed your income this month. Review flexible spending and essential commitments.' });
    else if (income > 0 && savings / income < 0.1) suggestionsList.push({ kind: 'tip', title: 'Build your savings gradually', detail: `Savings are ${Math.max(0, Math.round((savings / income) * 100))}% of income this month. Consider setting a small, realistic target and increasing it over time.` });
    if (income > 0 && emi / income >= 0.3) suggestionsList.push({ kind: 'warning', title: 'Review your EMI commitments', detail: `EMI payments are ${Math.round((emi / income) * 100)}% of this month's income. Check your budget before taking on new repayments.` });
    const prevMap = new Map(previous.map(row => [row.category, Number(row.amount)]));
    const previousExpenses = previous.reduce((total, row) => total + Number(row.amount), 0);
    if (previousExpenses > 0 && expenseTotal <= previousExpenses * 0.85) {
      const reduction = Math.round(((previousExpenses - expenseTotal) / previousExpenses) * 100);
      suggestionsList.push({ kind: 'positive', title: `You reduced recorded expenses by ${reduction}%`, detail: 'Nice work staying mindful of your spending compared with the same point last month. Keep tracking what is working for you.' });
    }
    for (const row of current) {
      const prior = prevMap.get(row.category) || 0;
      const now = Number(row.amount);
      if (prior > 0 && now >= prior * 1.2) {
        const pct = Math.round(((now - prior) / prior) * 100);
        const prompts = {
          Food: 'Plan meals and limit food orders where practical.',
          Shopping: 'Try setting a monthly shopping limit and pausing before non-essential purchases.',
          Transportation: 'Compare economical travel options for regular journeys.'
        };
        suggestionsList.push({ kind: 'tip', title: `${row.category} spending is up ${pct}% from the same point last month`, detail: prompts[row.category] || `Review recent ${row.category.toLowerCase()} purchases and decide which costs you can reduce.` });
      }
    }
    for (const budget of budgets) {
      const spent = Number(budget.spent);
      const limit = Number(budget.budget);
      if (spent >= limit) suggestionsList.push({ kind: 'warning', title: `${budget.category} budget exceeded`, detail: `You've spent ₹${spent.toFixed(2)} against a ₹${limit.toFixed(2)} budget this month.` });
      else if (spent >= limit * 0.8) suggestionsList.push({ kind: 'tip', title: `${budget.category} budget is nearly used`, detail: `You've used ${Math.round((spent / limit) * 100)}% of this month's budget.` });
      else if (spent > 0) suggestionsList.push({ kind: 'positive', title: `You're staying within your ${budget.category.toLowerCase()} budget`, detail: `You've spent ₹${spent.toFixed(2)} of your ₹${limit.toFixed(2)} limit so far this month.` });
    }
    if (!suggestionsList.length) suggestionsList.push({ kind: 'positive', title: 'You are building healthy money habits', detail: 'Keep recording your income and spending to get more personalized insights.' });
    res.json({ suggestions: suggestionsList, income, expenses: expenseTotal, emi, savings });
  } catch (error) {
    next(error);
  }
}

async function reports(req, res, next) {
  try {
    const [rows] = await db.execute(
      `SELECT months.month,
       COALESCE((SELECT SUM(amount) FROM income i WHERE i.user_id = ? AND DATE_FORMAT(i.date, '%Y-%m') = months.month),0) income,
       COALESCE((SELECT SUM(amount) FROM expenses e WHERE e.user_id = ? AND DATE_FORMAT(e.date, '%Y-%m') = months.month),0) expenses,
       COALESCE((SELECT SUM(amount) FROM emi_payments p WHERE p.user_id = ? AND p.status = 'paid' AND DATE_FORMAT(p.payment_date, '%Y-%m') = months.month),0) emi
       FROM (SELECT DATE_FORMAT(DATE_SUB(CURDATE(), INTERVAL 11 MONTH), '%Y-%m') month UNION ALL
       SELECT DATE_FORMAT(DATE_SUB(CURDATE(), INTERVAL 10 MONTH), '%Y-%m') UNION ALL
       SELECT DATE_FORMAT(DATE_SUB(CURDATE(), INTERVAL 9 MONTH), '%Y-%m') UNION ALL
       SELECT DATE_FORMAT(DATE_SUB(CURDATE(), INTERVAL 8 MONTH), '%Y-%m') UNION ALL
       SELECT DATE_FORMAT(DATE_SUB(CURDATE(), INTERVAL 7 MONTH), '%Y-%m') UNION ALL
       SELECT DATE_FORMAT(DATE_SUB(CURDATE(), INTERVAL 6 MONTH), '%Y-%m') UNION ALL
       SELECT DATE_FORMAT(DATE_SUB(CURDATE(), INTERVAL 5 MONTH), '%Y-%m') UNION ALL
       SELECT DATE_FORMAT(DATE_SUB(CURDATE(), INTERVAL 4 MONTH), '%Y-%m') UNION ALL
       SELECT DATE_FORMAT(DATE_SUB(CURDATE(), INTERVAL 3 MONTH), '%Y-%m') UNION ALL
       SELECT DATE_FORMAT(DATE_SUB(CURDATE(), INTERVAL 2 MONTH), '%Y-%m') UNION ALL
       SELECT DATE_FORMAT(DATE_SUB(CURDATE(), INTERVAL 1 MONTH), '%Y-%m') UNION ALL
       SELECT DATE_FORMAT(CURDATE(), '%Y-%m')) months ORDER BY months.month`,
      [req.session.userId, req.session.userId, req.session.userId]
    );
    const [categoriesResult] = await db.execute(
      `SELECT category, SUM(amount) AS amount FROM expenses WHERE user_id = ? AND date >= DATE_SUB(CURDATE(), INTERVAL 11 MONTH) GROUP BY category ORDER BY amount DESC`,
      [req.session.userId]
    );
    const months = rows.map(row => ({
      ...row,
      savings: centsToMoney(moneyToCents(row.income) - moneyToCents(row.expenses) - moneyToCents(row.emi))
    }));
    res.json({ months, categories: categoriesResult });
  } catch (error) {
    next(error);
  }
}

async function settings(req, res, next) {
  try {
    const name = String(req.body.name || '').trim();
    if (name.length < 2 || name.length > 100) return res.status(400).json({ error: 'Name must be between 2 and 100 characters.' });
    await db.execute('UPDATE users SET name = ? WHERE id = ?', [name, req.session.userId]);
    req.session.userName = name;
    res.json({ message: 'Profile updated.', name });
  } catch (error) {
    next(error);
  }
}

module.exports = { list, create, update, remove, listPayments, createPayment, dashboard, suggestions, reports, settings };
