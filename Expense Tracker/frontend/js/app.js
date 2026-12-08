const page = document.getElementById('page-content');
const pageName = page.dataset.page;
const currency = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2 });
const today = new Date();
const todayIso = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
const currentMonth = todayIso.slice(0, 7);
const navItems = [
  ['dashboard', 'Overview', '▦', 'dashboard.html'],
  ['income', 'Income', '↗', 'income.html'],
  ['expenses', 'Expenses', '↘', 'expenses.html'],
  ['emi', 'EMI & Loans', '◷', 'emi.html'],
  ['savings', 'Savings', '◈', 'savings.html'],
  ['budgets', 'Budgets', '▤', 'budgets.html'],
  ['suggestions', 'Smart suggestions', '✦', 'suggestions.html'],
  ['improve-income', 'Improve income', '↗', 'suggestions.html#income-ideas-panel'],
  ['reports', 'Reports', '▧', 'reports.html'],
  ['settings', 'Settings', '⚙', 'settings.html'],
  ['logout', 'Logout', '↪', '#logout']
];
let currentUser = null;
let dashboardCharts = [];

function escapeHtml(value) {
  return String(value == null ? '' : value).replace(/[&<>"']/g, char => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[char]));
}

function amount(value) {
  return currency.format(Number(value) || 0);
}

async function api(url, options) {
  const response = await fetch(url, { credentials: 'same-origin', ...options });
  const data = await response.json().catch(() => ({}));
  if (response.status === 401) {
    window.location.href = 'index.html';
    throw new Error('Please sign in again.');
  }
  if (!response.ok) throw new Error(data.error || 'Unable to load your information.');
  return data;
}

function notify(message, error) {
  const previous = document.querySelector('.app-toast');
  if (previous) previous.remove();
  const toast = document.createElement('div');
  toast.className = `app-toast${error ? ' error' : ''}`;
  toast.setAttribute('role', 'status');
  toast.textContent = message;
  document.body.appendChild(toast);
  window.setTimeout(() => toast.remove(), 3600);
}

function heading(title, subtitle, action = '') {
  return `<div class="page-heading"><div><p class="eyebrow">YOUR MONEY, AT A GLANCE</p><h1>${title}</h1><p>${subtitle}</p></div>${action ? `<div class="page-actions">${action}</div>` : ''}</div>`;
}

function renderShell() {
  const active = pageName;
  document.getElementById('sidebar').innerHTML = `
    <div class="sidebar-brand"><a class="brand" href="dashboard.html"><span class="brand-mark">S</span> smartspend</a></div>
    <p class="nav-caption">WORKSPACE</p>
    <nav class="side-nav" aria-label="Main navigation">
      ${navItems.map(([id, label, icon, href]) => `<a class="side-link${id === active || (id === 'improve-income' && active === 'suggestions' && location.hash === '#income-ideas-panel') ? ' active' : ''}" data-nav="${id}" href="${href}"><span class="side-icon" aria-hidden="true">${icon}</span>${label}</a>`).join('')}
    </nav>
    <div class="sidebar-bottom"><div class="sidebar-help"><strong>A little clarity goes a long way</strong><p>Keep your entries up to date to get more useful insights.</p></div></div>`;
  const title = navItems.find(item => item[0] === active)?.[1] || 'SmartSpend';
  document.getElementById('topbar').innerHTML = `
    <div class="topbar-title-wrap"><button class="icon-button" id="menu-toggle" aria-label="Open navigation">☰</button><p class="topbar-title">${title}</p></div>
    <div class="topbar-actions"><div class="user-chip"><span class="avatar" id="avatar-letter">S</span><span class="user-name" id="user-name">Your account</span></div><button class="btn btn-sm btn-outline-primary" id="logout-button">Sign out</button></div>`;
  document.getElementById('menu-toggle').addEventListener('click', () => document.getElementById('sidebar').classList.toggle('open'));
  const signOut = async () => {
    try { await api('/api/auth/logout', { method: 'POST' }); } catch (error) { notify(error.message, true); return; }
    window.location.href = 'index.html';
  };
  document.getElementById('logout-button').addEventListener('click', signOut);
  document.getElementById('sidebar').addEventListener('click', event => {
    const link = event.target.closest('a');
    if (!link) return;
    if (link.dataset.nav === 'logout') {
      event.preventDefault();
      signOut();
    }
    document.getElementById('sidebar').classList.remove('open');
  });
}

function setCurrentUser(user) {
  currentUser = user;
  document.getElementById('user-name').textContent = user.name || 'Your account';
  document.getElementById('avatar-letter').textContent = (user.name || 'S').trim().charAt(0).toUpperCase();
}

async function initialize() {
  try {
    const data = await api('/api/auth/me');
    renderShell();
    setCurrentUser(data.user);
    if (pageName === 'dashboard') await renderDashboard();
    else if (['income', 'expenses', 'emi', 'savings', 'budgets'].includes(pageName)) await renderResourcePage();
    else if (pageName === 'suggestions') await renderSuggestions();
    else if (pageName === 'reports') await renderReports();
    else if (pageName === 'settings') renderSettings();
  } catch (error) {
    if (error.message !== 'Please sign in again.') renderFatal(error.message);
  }
}

function renderFatal(message) {
  page.innerHTML = `<div class="notice notice-error">${escapeHtml(message)}</div>`;
}

const resourceInfo = {
  income: {
    title: 'Income', subtitle: 'Keep track of money coming in from every source.',
    endpoint: 'income', formTitle: 'Add income', formHint: 'Record a salary, side income or another source.',
    fields: [
      { key: 'category', label: 'Income category', type: 'select', required: true, options: ['Monthly Salary', 'Part-time Income', 'Freelancing', 'Business Income', 'Investment Returns', 'Other Income'] },
      { key: 'source', label: 'Income source', type: 'text', placeholder: 'e.g. Acme salary', required: true },
      { key: 'amount', label: 'Amount (₹)', type: 'number', min: '0.01', step: '0.01', required: true },
      { key: 'date', label: 'Received on', type: 'date', required: true },
      { key: 'description', label: 'Description (optional)', type: 'text', placeholder: 'Add a note' }
    ],
    columns: [['date', 'Date'], ['category', 'Category'], ['source', 'Source'], ['amount', 'Amount']]
  },
  expenses: {
    title: 'Expenses', subtitle: 'See where your money goes and find ways to spend intentionally.',
    endpoint: 'expenses', formTitle: 'Add expense', formHint: 'A quick note now makes your reports more useful.',
    fields: [
      { key: 'category', label: 'Expense category', type: 'select', required: true, options: ['Food', 'Transportation', 'Shopping', 'Education', 'Healthcare', 'Electricity', 'Rent', 'Entertainment', 'Groceries', 'Travel', 'Other Expenses'] },
      { key: 'amount', label: 'Amount (₹)', type: 'number', min: '0.01', step: '0.01', required: true },
      { key: 'date', label: 'Spent on', type: 'date', required: true },
      { key: 'description', label: 'Description (optional)', type: 'text', placeholder: 'What was this expense for?' },
      { key: 'payment_method', label: 'Payment method (optional)', type: 'text', placeholder: 'UPI, card, cash...' }
    ],
    columns: [['date', 'Date'], ['category', 'Category'], ['description', 'Description'], ['amount', 'Amount']]
  },
  emi: {
    title: 'EMI & Loans', subtitle: 'Keep loan details and payments together, so due dates do not catch you by surprise.',
    endpoint: 'loans', formTitle: 'Add a loan', formHint: 'Add the key details of a loan you are currently repaying.',
    fields: [
      { key: 'loan_name', label: 'Loan name', type: 'text', placeholder: 'e.g. Home loan', required: true },
      { key: 'total_amount', label: 'Original loan amount (₹)', type: 'number', min: '0.01', step: '0.01', required: true },
      { key: 'remaining_balance', label: 'Remaining balance (₹)', type: 'number', min: '0', step: '0.01', required: true },
      { key: 'monthly_emi', label: 'Monthly EMI (₹)', type: 'number', min: '0.01', step: '0.01', required: true },
      { key: 'interest_rate', label: 'Interest rate (%)', type: 'number', min: '0', max: '100', step: '0.01' },
      { key: 'start_date', label: 'Loan start date', type: 'date', required: true },
      { key: 'end_date', label: 'Loan end date', type: 'date' },
      { key: 'next_payment_date', label: 'Next EMI date', type: 'date' }
    ],
    columns: [['loan_name', 'Loan'], ['total_amount', 'Original amount'], ['remaining_balance', 'Balance'], ['monthly_emi', 'Monthly EMI'], ['loan_progress', 'Repaid'], ['next_payment_date', 'Next payment']]
  },
  savings: {
    title: 'Savings goals', subtitle: 'Choose a goal and keep an eye on how close you are to reaching it.',
    endpoint: 'savings', formTitle: 'Create a savings goal', formHint: 'Set a monthly target or build an emergency fund.',
    fields: [
      { key: 'name', label: 'Goal name', type: 'text', placeholder: 'e.g. Emergency fund', required: true },
      { key: 'goal_type', label: 'Goal type', type: 'select', required: true, options: [{ value: 'monthly', label: 'Monthly savings' }, { value: 'emergency', label: 'Emergency fund' }] },
      { key: 'target_amount', label: 'Target amount (₹)', type: 'number', min: '0.01', step: '0.01', required: true },
      { key: 'current_amount', label: 'Saved so far (₹)', type: 'number', min: '0', step: '0.01', value: '0' },
      { key: 'target_date', label: 'Target date (optional)', type: 'date' }
    ],
    columns: [['name', 'Goal'], ['goal_type', 'Type'], ['target_amount', 'Target'], ['current_amount', 'Saved'], ['goal_progress', 'Progress']]
  },
  budgets: {
    title: 'Monthly budgets', subtitle: 'Set a monthly limit for each category and get a heads-up as you approach it.',
    endpoint: 'budgets', formTitle: 'Set a category budget', formHint: 'Saving an existing category and month updates its limit.',
    fields: [
      { key: 'category', label: 'Expense category', type: 'select', required: true, options: ['Food', 'Transportation', 'Shopping', 'Education', 'Healthcare', 'Electricity', 'Rent', 'Entertainment', 'Groceries', 'Travel', 'Other Expenses'] },
      { key: 'amount', label: 'Monthly limit (₹)', type: 'number', min: '0.01', step: '0.01', required: true },
      { key: 'month', label: 'Budget month', type: 'month', required: true }
    ],
    columns: [['category', 'Category'], ['amount', 'Monthly limit'], ['month', 'Month']]
  }
};

function fieldControl(field) {
  const required = field.required ? ' required' : '';
  const value = field.value !== undefined ? ` value="${escapeHtml(field.value)}"` : '';
  let control;
  if (field.type === 'select') {
    control = `<select class="form-select" name="${field.key}" id="field-${field.key}"${required}><option value="">Choose one</option>${field.options.map(option => {
      const optionValue = typeof option === 'string' ? option : option.value;
      const label = typeof option === 'string' ? option : option.label;
      return `<option value="${escapeHtml(optionValue)}">${escapeHtml(label)}</option>`;
    }).join('')}</select>`;
  } else {
    control = `<input class="form-control" type="${field.type}" name="${field.key}" id="field-${field.key}"${field.min ? ` min="${field.min}"` : ''}${field.max ? ` max="${field.max}"` : ''}${field.step ? ` step="${field.step}"` : ''}${field.placeholder ? ` placeholder="${escapeHtml(field.placeholder)}"` : ''}${field.type === 'date' && field.required ? ` value="${todayIso}"` : ''}${field.type === 'month' ? ` value="${currentMonth}"` : ''}${value}${required}>`;
  }
  return `<div><label class="form-label" for="field-${field.key}">${escapeHtml(field.label)}</label>${control}</div>`;
}

function resourceMarkup(config) {
  const filters = ['income', 'expenses'].includes(pageName) ? `
    <div class="filter-row">
      <input class="form-control" id="record-search" type="search" placeholder="Search records…" aria-label="Search records">
      <input class="form-control" id="record-month" type="month" value="${currentMonth}" aria-label="Filter by month">
      <button class="btn btn-outline-primary btn-sm" id="filter-reset" type="button">All</button>
    </div>` : pageName === 'budgets' ? `<div class="filter-row"><input class="form-control" id="budget-month-filter" type="month" value="${currentMonth}" aria-label="Choose budget month"></div>` : '';
  const columns = config.columns.map(([, label]) => `<th>${label}</th>`).join('');
  return `${heading(config.title, config.subtitle)}
    <div id="resource-alert"></div>
    <div id="resource-summary"></div>
    ${pageName === 'emi' ? '<section class="panel mb-3" id="loan-reminders"><div class="panel-heading"><div><h3>Upcoming EMI reminders</h3><p>Loans with a payment date in the next 30 days.</p></div></div><div id="loan-reminders-list"></div></section>' : ''}
    <div class="resource-layout">
      <section class="form-panel">
        <h3 id="resource-form-title">${config.formTitle}</h3><p>${config.formHint}</p>
        <form class="resource-form" id="resource-form">${config.fields.map(fieldControl).join('')}
          <div class="d-flex gap-2 mt-1"><button class="btn btn-primary flex-grow-1" type="submit" id="resource-submit">Save record</button><button class="btn btn-light d-none" type="button" id="cancel-edit">Cancel</button></div>
        </form>
      </section>
      <section class="panel records-panel">
        <div class="panel-heading"><div><h3>${config.endpoint === 'loans' ? 'Your loans' : config.endpoint === 'savings' ? 'Your goals' : config.endpoint === 'budgets' ? 'This month’s limits' : 'Your records'}</h3><p id="records-subtitle">Your personal history</p></div></div>
        ${filters}
        <div class="table-wrap"><table class="table"><thead><tr>${columns}<th class="text-end">Actions</th></tr></thead><tbody id="records-body"></tbody></table></div>
        <div class="empty-state d-none" id="records-empty">No records yet. Add your first one to get started.</div>
      </section>
    </div>
    ${pageName === 'emi' ? `<section class="panel mt-3"><div class="panel-heading"><div><h3>Record an EMI payment</h3><p>Payments are linked to your loan and reduce its remaining balance.</p></div></div><form id="payment-form" class="row g-2 align-items-end"><div class="col-md-4"><label class="form-label" for="payment-loan">Loan</label><select class="form-select" id="payment-loan" required><option value="">Choose loan</option></select></div><div class="col-md-3"><label class="form-label" for="payment-amount">Amount (₹)</label><input class="form-control" type="number" min="0.01" step="0.01" id="payment-amount" required></div><div class="col-md-3"><label class="form-label" for="payment-date">Payment date</label><input class="form-control" type="date" id="payment-date" value="${todayIso}" required></div><div class="col-md-2"><button class="btn btn-primary w-100" type="submit">Record payment</button></div></form></section><section class="panel mt-3"><div class="panel-heading"><div><h3>Payment history</h3><p>Payments recorded against your loans.</p></div></div><div class="table-wrap"><table class="table"><thead><tr><th>Date</th><th>Loan</th><th>Amount</th><th>Status</th></tr></thead><tbody id="payments-body"></tbody></table></div><div class="empty-state d-none" id="payments-empty">No EMI payments recorded yet.</div></section>` : ''}
    ${pageName === 'budgets' ? `<section class="panel mt-3"><div class="panel-heading"><div><h3>Spending against your limits</h3><p>Actual spending is calculated from the selected month’s expense entries.</p></div></div><div id="budget-progress"></div></section>` : ''}`;
}

function setFormValue(form, field, value) {
  const control = form.elements.namedItem(field);
  if (control) control.value = value == null ? '' : String(value).slice(0, field === 'month' ? 7 : undefined);
}

function formatCell(field, record) {
  const value = record[field];
  if (field === 'goal_progress') {
    const percent = Number(record.target_amount) > 0 ? Math.max(0, Math.min(100, Number(record.current_amount) / Number(record.target_amount) * 100)) : 0;
    return `<div style="min-width:85px"><div class="summary-foot mb-1">${percent.toFixed(0)}%</div><div class="progress"><div class="progress-bar" style="width:${percent}%"></div></div></div>`;
  }
  if (field === 'loan_progress') {
    const percent = Number(record.total_amount) > 0 ? Math.max(0, Math.min(100, (Number(record.total_amount) - Number(record.remaining_balance)) / Number(record.total_amount) * 100)) : 0;
    return `<div style="min-width:85px"><div class="summary-foot mb-1">${percent.toFixed(0)}%</div><div class="progress"><div class="progress-bar" style="width:${percent}%"></div></div></div>`;
  }
  if (field === 'amount' || field === 'monthly_emi' || field === 'remaining_balance' || field === 'total_amount' || field === 'target_amount' || field === 'current_amount') return amount(value);
  if (field === 'goal_type') return value === 'emergency' ? 'Emergency fund' : 'Monthly savings';
  if (field === 'date' || field === 'start_date' || field === 'end_date' || field === 'next_payment_date' || field === 'target_date') return value ? escapeHtml(String(value).slice(0, 10)) : '—';
  return escapeHtml(value || '—');
}

let activeRecords = [];
let activeConfig = null;
let searchTimer = null;

async function loadResourceRecords() {
  const search = document.getElementById('record-search')?.value || '';
  const monthFilter = document.getElementById('record-month')?.value || document.getElementById('budget-month-filter')?.value || '';
  const params = new URLSearchParams();
  if (pageName === 'expenses' || pageName === 'income') {
    if (search) params.set('search', search);
    if (monthFilter) params.set('month', monthFilter);
  }
  if (pageName === 'budgets') params.set('month', monthFilter || currentMonth);
  try {
    const data = await api(`/api/finance/${activeConfig.endpoint}?${params.toString()}`);
    activeRecords = data.records;
    renderRecords();
  } catch (error) { renderFatal(error.message); }
}

function renderRecords() {
  const tbody = document.getElementById('records-body');
  const empty = document.getElementById('records-empty');
  if (!tbody) return;
  const cols = activeConfig.columns;
  tbody.innerHTML = activeRecords.map(record => `<tr data-id="${record.id}">
    ${cols.map(([field]) => `<td>${formatCell(field, record)}</td>`).join('')}
    <td class="text-end"><div class="table-action">
      <button class="action-link edit-record" type="button" data-id="${record.id}">Edit</button>
      <button class="action-link delete delete-record" type="button" data-id="${record.id}">Delete</button>
    </div></td>
  </tr>`).join('');
  empty.classList.toggle('d-none', activeRecords.length > 0);
  const subtitle = document.getElementById('records-subtitle');
  if (subtitle) subtitle.textContent = `${activeRecords.length} ${activeRecords.length === 1 ? 'record' : 'records'} shown`;
  if (pageName === 'emi') renderPayments();
  if (pageName === 'emi') renderLoanReminders();
  if (pageName === 'budgets') renderBudgetProgress();
  if (pageName === 'savings') renderSavingsSummary();
  if (pageName === 'emi') renderLoanSummary();
}

function renderLoanReminders() {
  const host = document.getElementById('loan-reminders-list');
  if (!host) return;
  const todayDate = new Date(`${todayIso}T00:00:00`);
  const soon = activeRecords.filter(record => {
    if (!record.next_payment_date || Number(record.remaining_balance) <= 0) return false;
    const due = new Date(`${String(record.next_payment_date).slice(0, 10)}T00:00:00`);
    const days = Math.ceil((due - todayDate) / 86400000);
    return days <= 30;
  });
  host.innerHTML = soon.length ? soon.map(record => {
    const date = String(record.next_payment_date).slice(0, 10);
    const days = Math.ceil((new Date(`${date}T00:00:00`) - todayDate) / 86400000);
    const note = days < 0 ? `Overdue by ${Math.abs(days)} day${Math.abs(days) === 1 ? '' : 's'}` : days === 0 ? 'Due today' : `Due in ${days} day${days === 1 ? '' : 's'}`;
    return `<div class="budget-item"><div class="budget-meta"><strong>${escapeHtml(record.loan_name)}</strong><span>${amount(record.monthly_emi)} · ${escapeHtml(note)}</span></div><div class="summary-foot">Payment date: ${escapeHtml(date)}</div></div>`;
  }).join('') : '<div class="empty-state">No EMI payments are due in the next 30 days. Add a next payment date to a loan to see reminders here.</div>';
}

async function renderSavingsSummary() {
  const target = activeRecords.reduce((sum, item) => sum + Number(item.target_amount), 0);
  const saved = activeRecords.reduce((sum, item) => sum + Number(item.current_amount), 0);
  try {
    const dashboard = await api('/api/finance/dashboard?range=month');
    const surplus = dashboard.totals.savings;
    document.getElementById('resource-summary').innerHTML = `<div class="summary-grid"><div class="summary-card${surplus >= 0 ? ' positive' : ' negative'}"><div class="summary-top">This month’s net savings <span class="summary-icon">◎</span></div><h2>${amount(surplus)}</h2><div class="summary-foot">Income − expenses − paid EMI</div></div><div class="summary-card"><div class="summary-top">Total goal amount <span class="summary-icon">◈</span></div><h2>${amount(target)}</h2><div class="summary-foot">Across your savings goals</div></div><div class="summary-card positive"><div class="summary-top">Goal contributions <span class="summary-icon">↗</span></div><h2>${amount(saved)}</h2><div class="summary-foot">${target > 0 ? Math.min(100, Math.round(saved / target * 100)) : 0}% of all targets</div></div><div class="summary-card"><div class="summary-top">Still to save <span class="summary-icon">＋</span></div><h2>${amount(Math.max(0, target - saved))}</h2><div class="summary-foot">Based on the goals you set</div></div></div>`;
  } catch (error) { notify(error.message, true); }
}

function renderLoanSummary() {
  const balance = activeRecords.reduce((sum, item) => sum + Number(item.remaining_balance), 0);
  const emi = activeRecords.reduce((sum, item) => sum + Number(item.monthly_emi), 0);
  const nextDates = activeRecords.map(item => item.next_payment_date).filter(Boolean).sort();
  const [paidData] = window.paymentRecords || [[]];
  const paid = paidData.reduce((sum, item) => sum + Number(item.amount), 0);
  const remainingCount = activeRecords.reduce((sum, item) => sum + (Number(item.monthly_emi) > 0 ? Math.ceil(Number(item.remaining_balance) / Number(item.monthly_emi)) : 0), 0);
  document.getElementById('resource-summary').innerHTML = `<div class="summary-grid"><div class="summary-card"><div class="summary-top">Monthly EMI commitments <span class="summary-icon">◷</span></div><h2>${amount(emi)}</h2><div class="summary-foot">Across ${activeRecords.length} active loans</div></div><div class="summary-card"><div class="summary-top">Outstanding balance <span class="summary-icon">↗</span></div><h2>${amount(balance)}</h2><div class="summary-foot">About ${remainingCount} monthly payments remaining</div></div><div class="summary-card positive"><div class="summary-top">Payments recorded <span class="summary-icon">✓</span></div><h2>${paidData.length}</h2><div class="summary-foot">${amount(paid)} recorded in total</div></div></div>`;
}

async function renderPayments() {
  const select = document.getElementById('payment-loan');
  select.innerHTML = `<option value="">Choose loan</option>${activeRecords.filter(record => Number(record.remaining_balance) > 0).map(record => `<option value="${record.id}">${escapeHtml(record.loan_name)} · ${amount(record.remaining_balance)} remaining</option>`).join('')}`;
  try {
    const data = await api('/api/finance/payments');
    window.paymentRecords = [data.records];
    document.getElementById('payments-body').innerHTML = data.records.map(record => `<tr><td>${escapeHtml(String(record.payment_date).slice(0, 10))}</td><td>${escapeHtml(record.loan_name)}</td><td>${amount(record.amount)}</td><td><span class="tag">${escapeHtml(record.status)}</span></td></tr>`).join('');
    document.getElementById('payments-empty').classList.toggle('d-none', data.records.length > 0);
    renderLoanSummary();
  } catch (error) { notify(error.message, true); }
}

async function renderBudgetProgress() {
  const host = document.getElementById('budget-progress');
  if (!activeRecords.length) {
    host.innerHTML = '<div class="empty-state">Set a category budget to see your spending progress.</div>';
    return;
  }
  try {
    const month = document.getElementById('budget-month-filter')?.value || currentMonth;
    const { records } = await api(`/api/finance/expenses?month=${encodeURIComponent(month)}`);
    const spending = new Map();
    records.forEach(record => spending.set(record.category, (spending.get(record.category) || 0) + Number(record.amount)));
    host.innerHTML = activeRecords.map(budget => {
      const spent = spending.get(budget.category) || 0;
      const cap = Number(budget.amount);
      const pct = cap > 0 ? Math.round(spent / cap * 100) : 0;
      const state = pct >= 100 ? 'budget-over' : pct >= 80 ? 'budget-warning' : '';
      return `<div class="budget-item ${state}"><div class="budget-meta"><strong>${escapeHtml(budget.category)}</strong><span>${amount(spent)} spent · ${amount(Math.max(0, cap - spent))} left of ${amount(cap)}</span></div><div class="progress" role="progressbar" aria-valuenow="${Math.min(pct, 100)}" aria-valuemin="0" aria-valuemax="100"><div class="progress-bar" style="width:${Math.min(pct, 100)}%"></div></div><div class="summary-foot mt-2">${pct >= 100 ? 'Budget exceeded' : pct >= 80 ? `${pct}% used — approaching your limit` : `${pct}% used`}</div></div>`;
    }).join('');
  } catch (error) { host.innerHTML = `<div class="notice notice-error">${escapeHtml(error.message)}</div>`; }
}

async function renderResourcePage() {
  activeConfig = resourceInfo[pageName];
  page.innerHTML = resourceMarkup(activeConfig);
  const form = document.getElementById('resource-form');
  const alert = document.getElementById('resource-alert');
  const cancel = document.getElementById('cancel-edit');
  const submit = document.getElementById('resource-submit');
  await loadResourceRecords();

  form.addEventListener('submit', async event => {
    event.preventDefault();
    const payload = Object.fromEntries(new FormData(form));
    if (pageName === 'loans' && Number(payload.remaining_balance) > Number(payload.total_amount)) {
      notify('Remaining balance cannot be greater than the original loan amount.', true);
      return;
    }
    submit.disabled = true;
    try {
      const id = form.dataset.recordId;
      const data = await api(`/api/finance/${activeConfig.endpoint}${id ? `/${id}` : ''}`, {
        method: id ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      if (pageName === 'budgets') document.getElementById('budget-month-filter').value = payload.month;
      notify(data.message || 'Record saved.');
      form.reset();
      delete form.dataset.recordId;
      activeConfig.fields.forEach(field => {
        if (field.type === 'date') setFormValue(form, field.key, field.required ? todayIso : '');
        if (field.type === 'month') setFormValue(form, field.key, currentMonth);
        if (field.value !== undefined) setFormValue(form, field.key, field.value);
      });
      document.getElementById('resource-form-title').textContent = activeConfig.formTitle;
      submit.textContent = 'Save record';
      cancel.classList.add('d-none');
      await loadResourceRecords();
    } catch (error) { alert.innerHTML = `<div class="notice notice-error mb-3">${escapeHtml(error.message)}</div>`; }
    finally { submit.disabled = false; }
  });

  cancel.addEventListener('click', () => {
    form.reset();
    delete form.dataset.recordId;
    activeConfig.fields.forEach(field => {
      if (field.type === 'date') setFormValue(form, field.key, field.required ? todayIso : '');
      if (field.type === 'month') setFormValue(form, field.key, currentMonth);
      if (field.value !== undefined) setFormValue(form, field.key, field.value);
    });
    document.getElementById('resource-form-title').textContent = activeConfig.formTitle;
    submit.textContent = 'Save record';
    cancel.classList.add('d-none');
  });

  document.getElementById('records-body').addEventListener('click', async event => {
    const edit = event.target.closest('.edit-record');
    const remove = event.target.closest('.delete-record');
    const record = activeRecords.find(item => String(item.id) === String((edit || remove)?.dataset.id));
    if (edit && record) {
      form.dataset.recordId = record.id;
      activeConfig.fields.forEach(field => setFormValue(form, field.key, record[field.key]));
      document.getElementById('resource-form-title').textContent = 'Edit record';
      submit.textContent = 'Update record';
      cancel.classList.remove('d-none');
      form.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
    if (remove && record && window.confirm('Delete this record? This cannot be undone.')) {
      try {
        const data = await api(`/api/finance/${activeConfig.endpoint}/${record.id}`, { method: 'DELETE' });
        notify(data.message || 'Record deleted.');
        await loadResourceRecords();
      } catch (error) { notify(error.message, true); }
    }
  });

  const search = document.getElementById('record-search');
  if (search) search.addEventListener('input', () => {
    window.clearTimeout(searchTimer);
    searchTimer = window.setTimeout(loadResourceRecords, 250);
  });
  const month = document.getElementById('record-month');
  if (month) month.addEventListener('change', loadResourceRecords);
  const budgetMonth = document.getElementById('budget-month-filter');
  if (budgetMonth) budgetMonth.addEventListener('change', loadResourceRecords);
  const reset = document.getElementById('filter-reset');
  if (reset) reset.addEventListener('click', () => {
    document.getElementById('record-search').value = '';
    document.getElementById('record-month').value = '';
    loadResourceRecords();
  });
  const paymentForm = document.getElementById('payment-form');
  if (paymentForm) paymentForm.addEventListener('submit', async event => {
    event.preventDefault();
    const button = paymentForm.querySelector('button');
    button.disabled = true;
    try {
      const data = await api('/api/finance/payments', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          loan_id: document.getElementById('payment-loan').value,
          amount: document.getElementById('payment-amount').value,
          payment_date: document.getElementById('payment-date').value
        })
      });
      notify(data.message);
      paymentForm.reset();
      document.getElementById('payment-date').value = todayIso;
      await loadResourceRecords();
    } catch (error) { notify(error.message, true); }
    finally { button.disabled = false; }
  });
}

function destroyCharts() {
  dashboardCharts.forEach(chart => chart.destroy());
  dashboardCharts = [];
}

function chartOptions(legend = false) {
  return {
    responsive: true, maintainAspectRatio: false,
    plugins: { legend: { display: legend, position: 'bottom', labels: { usePointStyle: true, boxWidth: 7, padding: 18, font: { family: 'DM Sans', size: 11 } } } },
    scales: { x: { grid: { display: false }, border: { display: false }, ticks: { color: '#9295a7', font: { family: 'DM Sans', size: 10 } } }, y: { beginAtZero: true, border: { display: false }, grid: { color: '#f0f0f5' }, ticks: { color: '#9295a7', font: { family: 'DM Sans', size: 10 }, callback: value => `₹${Number(value).toLocaleString('en-IN')}` } } }
  };
}

async function renderDashboard(range = 'month') {
  try {
    const data = await api(`/api/finance/dashboard?range=${range}`);
    const totals = data.totals;
    const cards = [
      ['Income', totals.income, '↗', 'Recorded income'],
      ['Expenses', totals.expenses, '↘', 'Recorded expenses'],
      ['EMI payments', totals.emi, '◷', 'Paid in this period'],
      ['Savings', totals.savings, '◈', 'Income − expenses − EMI'],
      ['Remaining balance', totals.balance, '◎', 'After recorded spending'],
      ['Savings percentage', `${totals.savingsPercentage.toFixed(1)}%`, '％', 'Savings as a share of income']
    ];
    page.innerHTML = `${heading(`Good ${greeting()}, ${escapeHtml(currentUser.name.split(' ')[0])}`, 'Here’s what your money is doing this period.', `<select class="form-select period-select" id="dashboard-range" aria-label="Dashboard date range"><option value="day">Today</option><option value="week">Last 7 days</option><option value="month" selected>This month</option><option value="year">This year</option></select>`)}
      <div class="summary-grid">${cards.map(([label, value, icon, foot], index) => `<article class="summary-card${index === 3 && Number(value) >= 0 ? ' positive' : index === 3 ? ' negative' : ''}"><div class="summary-top">${label}<span class="summary-icon">${icon}</span></div><h2>${typeof value === 'number' ? amount(value) : value}</h2><div class="summary-foot">${foot}</div></article>`).join('')}</div>
      <div class="dashboard-grid"><section class="panel"><div class="panel-heading"><div><h3>Income vs. expenses</h3><p>Your last six months</p></div></div><div class="panel-body-chart"><canvas id="income-expense-chart" aria-label="Income and expenses over six months"></canvas></div></section>
        <section class="panel"><div class="panel-heading"><div><h3>Spending by category</h3><p>This month’s expense mix</p></div></div><div class="panel-body-chart"><canvas id="category-chart" aria-label="Expenses by category"></canvas></div></section></div>
      <div class="dashboard-grid"><section class="panel"><div class="panel-heading"><div><h3>Savings progress</h3><p>Your current savings compared with income</p></div></div><div class="panel-body-chart"><canvas id="savings-chart" aria-label="Savings progress"></canvas></div></section>
        <section class="panel"><div class="panel-heading"><div><h3>Recent activity</h3><p>Your latest income and expenses</p></div><a class="small-link" href="expenses.html">View all</a></div><div class="transaction-list">${data.recent.length ? data.recent.map(record => `<div class="transaction-row"><span class="transaction-icon">${record.type === 'income' ? '↗' : '↘'}</span><div class="transaction-main"><strong>${escapeHtml(record.title || record.category)}</strong><span>${escapeHtml(record.category)} · ${escapeHtml(String(record.date).slice(0, 10))}</span></div><span class="transaction-amount ${record.type === 'income' ? 'income-text' : 'expense-text'}">${record.type === 'income' ? '+' : '−'}${amount(record.amount)}</span></div>`).join('') : '<div class="empty-state">No activity for this period yet. Add an income or expense to see it here.</div>'}</div></section></div>`;
    document.getElementById('dashboard-range').value = range;
    document.getElementById('dashboard-range').addEventListener('change', event => renderDashboard(event.target.value));
    destroyCharts();
    const labels = data.monthly.map(item => new Date(`${item.month}-01T00:00:00`).toLocaleDateString('en-IN', { month: 'short' }));
    dashboardCharts.push(new Chart(document.getElementById('income-expense-chart'), {
      type: 'bar', data: { labels, datasets: [
        { label: 'Income', data: data.monthly.map(item => Number(item.income)), backgroundColor: '#6258d9', borderRadius: 5, maxBarThickness: 22 },
        { label: 'Expenses', data: data.monthly.map(item => Number(item.expenses)), backgroundColor: '#c7c3f5', borderRadius: 5, maxBarThickness: 22 }
      ] }, options: { ...chartOptions(), plugins: { ...chartOptions().plugins, legend: { display: true, position: 'top', align: 'end', labels: { usePointStyle: true, boxWidth: 7, font: { family: 'DM Sans', size: 11 } } } } }
    }));
    dashboardCharts.push(new Chart(document.getElementById('category-chart'), {
      type: 'doughnut', data: { labels: data.categories.map(item => item.category), datasets: [{ data: data.categories.map(item => Number(item.amount)), backgroundColor: ['#6258d9', '#8e83ed', '#b5aff5', '#71b9a2', '#f0b765', '#e6798b', '#64a6d9', '#b5c664', '#db92c2', '#e59b69', '#9d9fbd'], borderWidth: 0 }] },
      options: { responsive: true, maintainAspectRatio: false, cutout: '67%', plugins: { legend: { display: true, position: 'bottom', labels: { usePointStyle: true, boxWidth: 7, padding: 13, font: { family: 'DM Sans', size: 10 } } } } }
    }));
    dashboardCharts.push(new Chart(document.getElementById('savings-chart'), {
      type: 'line',             data: { labels, datasets: [{ label: 'Monthly savings', data: data.monthly.map(item => Number(item.savings)), borderColor: '#6258d9', backgroundColor: 'rgba(98,88,217,.12)', fill: true, tension: .35, pointRadius: 3 }] },
      options: chartOptions()
    }));
  } catch (error) { renderFatal(error.message); }
}

function greeting() {
  const hour = new Date().getHours();
  return hour < 12 ? 'morning' : hour < 17 ? 'afternoon' : 'evening';
}

async function renderSuggestions() {
  page.innerHTML = `${heading('Smart suggestions', 'A few useful ideas based on the financial activity you have recorded.')}
    <div class="suggestion-layout"><section><div id="smart-insights"></div></section>
    <aside class="suggestion-aside" id="income-ideas-panel"><p class="eyebrow" style="color:#dedbff">GROW YOUR OPTIONS</p><h3>Improve Your Income</h3><p>Practical, steady ways to strengthen your earning potential. Results depend on your skills and circumstances.</p><ul id="income-ideas"></ul></aside></div>`;
  try {
    const data = await api('/api/finance/suggestions');
    document.getElementById('smart-insights').innerHTML = data.suggestions.map(item => `<article class="insight-card ${escapeHtml(item.kind)}"><span class="insight-icon">${item.kind === 'warning' ? '!' : item.kind === 'positive' ? '✓' : '✦'}</span><div><h3>${escapeHtml(item.title)}</h3><p>${escapeHtml(item.detail)}</p></div></article>`).join('');
    const ideas = [];
    if (!data.income) ideas.push('Record every income source so you can understand your baseline.');
    if (data.savings <= 0) ideas.push('Review your skills and experience for a realistic path to additional or higher-paid work.');
    else ideas.push('Consider setting aside time for a skill that supports your longer-term career goals.');
    if (data.expenses > data.income * .7 && data.income > 0) ideas.push('If it fits your schedule, explore occasional freelance or part-time work without relying on uncertain earnings.');
    ideas.push('Track any new income separately to see whether it is consistent and worthwhile.');
    document.getElementById('income-ideas').innerHTML = ideas.map(idea => `<li>${escapeHtml(idea)}</li>`).join('');
    if (location.hash === '#income-ideas-panel') document.getElementById('income-ideas-panel').scrollIntoView({ behavior: 'smooth', block: 'start' });
  } catch (error) { renderFatal(error.message); }
}

async function renderReports() {
  page.innerHTML = `${heading('Reports & analytics', 'A longer view of your recorded income, expenses and EMI payments.', `<button class="btn btn-outline-primary report-export" id="download-csv">↓ Download CSV</button>`)}
    <div class="report-layout"><section class="panel"><div class="panel-heading"><div><h3>Monthly financial summary</h3><p>Up to the last 12 months</p></div></div><div class="panel-body-chart"><canvas id="report-trend-chart" aria-label="Monthly income, expenses, and EMI payments"></canvas></div>
      <div class="table-wrap report-table"><table class="table"><thead><tr><th>Month</th><th>Income</th><th>Expenses</th><th>EMI</th><th>Net savings</th></tr></thead><tbody id="report-months"></tbody></table></div></section>
    <section class="panel"><div class="panel-heading"><div><h3>Expenses by category</h3><p>Recorded over the past year</p></div></div><div class="panel-body-chart"><canvas id="report-category-chart" aria-label="Expense categories over the past year"></canvas></div><div id="report-category-list"></div><div class="panel-heading mt-4"><div><h3>Category spending comparison</h3><p>Compare total recorded spending by category.</p></div></div><div class="panel-body-chart"><canvas id="report-category-bar" aria-label="Category spending comparison bar chart"></canvas></div></section></div>`;
  try {
    const data = await api('/api/finance/reports');
    const labels = data.months.map(row => row.month);
    document.getElementById('report-months').innerHTML = data.months.slice().reverse().map(row => {
      const net = Number(row.savings);
      return `<tr><td>${new Date(`${row.month}-01T00:00:00`).toLocaleDateString('en-IN', { month: 'short', year: 'numeric' })}</td><td>${amount(row.income)}</td><td>${amount(row.expenses)}</td><td>${amount(row.emi)}</td><td class="${net >= 0 ? 'income-text' : 'expense-text'}">${amount(net)}</td></tr>`;
    }).join('');
    document.getElementById('report-category-list').innerHTML = data.categories.map(item => `<div class="budget-item"><div class="budget-meta"><strong>${escapeHtml(item.category)}</strong><span>${amount(item.amount)}</span></div></div>`).join('') || '<div class="empty-state">No expense categories recorded yet.</div>';
    new Chart(document.getElementById('report-trend-chart'), {
      type: 'line',
      data: { labels: labels.map(item => new Date(`${item}-01T00:00:00`).toLocaleDateString('en-IN', { month: 'short', year: '2-digit' })), datasets: [
        { label: 'Income', data: data.months.map(row => Number(row.income)), borderColor: '#6258d9', backgroundColor: 'rgba(98,88,217,.08)', tension: .35 },
        { label: 'Expenses', data: data.months.map(row => Number(row.expenses)), borderColor: '#e17d91', backgroundColor: 'rgba(225,125,145,.08)', tension: .35 },
        { label: 'EMI', data: data.months.map(row => Number(row.emi)), borderColor: '#e7aa55', backgroundColor: 'rgba(231,170,85,.08)', tension: .35 }
      ] }, options: { ...chartOptions(), plugins: { ...chartOptions().plugins, legend: { display: true, position: 'top', align: 'end', labels: { usePointStyle: true, boxWidth: 7, font: { family: 'DM Sans', size: 10 } } } } }
    });
    new Chart(document.getElementById('report-category-chart'), {
      type: 'pie', data: { labels: data.categories.map(item => item.category), datasets: [{ data: data.categories.map(item => Number(item.amount)), backgroundColor: ['#6258d9', '#8e83ed', '#b5aff5', '#71b9a2', '#f0b765', '#e6798b', '#64a6d9', '#b5c664', '#db92c2', '#e59b69', '#9d9fbd'], borderWidth: 1, borderColor: '#fff' }] },
      options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: true, position: 'bottom', labels: { usePointStyle: true, boxWidth: 7, padding: 11, font: { family: 'DM Sans', size: 10 } } } } }
    });
    new Chart(document.getElementById('report-category-bar'), {
      type: 'bar',
      data: { labels: data.categories.map(item => item.category), datasets: [{ label: 'Expenses', data: data.categories.map(item => Number(item.amount)), backgroundColor: '#8e83ed', borderRadius: 4, maxBarThickness: 24 }] },
      options: {
        responsive: true, maintainAspectRatio: false, indexAxis: 'y',
        plugins: { legend: { display: false } },
        scales: {
          x: { beginAtZero: true, grid: { color: '#f0f0f5' }, ticks: { color: '#9295a7', callback: value => `₹${Number(value).toLocaleString('en-IN')}` } },
          y: { grid: { display: false }, ticks: { color: '#777b91', font: { family: 'DM Sans', size: 10 } } }
        }
      }
    });
    document.getElementById('download-csv').addEventListener('click', () => {
      const rows = [['Month', 'Income (INR)', 'Expenses (INR)', 'EMI payments (INR)', 'Savings (INR)']];
      data.months.forEach(row => rows.push([row.month, row.income, row.expenses, row.emi, row.savings]));
      rows.push([]);
      rows.push(['Expense category', 'Amount (INR)']);
      data.categories.forEach(row => rows.push([row.category, row.amount]));
      const csv = rows.map(row => row.map(value => `"${String(value == null ? '' : value).replace(/"/g, '""')}"`).join(',')).join('\r\n');
      const link = document.createElement('a');
      link.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
      link.download = `smartspend-report-${currentMonth}.csv`;
      link.click();
      URL.revokeObjectURL(link.href);
    });
  } catch (error) { renderFatal(error.message); }
}

function renderSettings() {
  page.innerHTML = `${heading('Settings', 'Update your profile details. Your financial records remain private to your account.')}
    <section class="form-panel profile-card"><h3>Profile</h3><p>Change the name shown in your SmartSpend workspace.</p><div id="settings-alert"></div>
    <form id="settings-form"><label class="form-label" for="profile-name">Your name</label><input class="form-control mb-3" id="profile-name" name="name" minlength="2" maxlength="100" required value="${escapeHtml(currentUser.name)}"><button class="btn btn-primary" type="submit">Save changes</button></form></section>`;
  document.getElementById('settings-form').addEventListener('submit', async event => {
    event.preventDefault();
    const button = event.currentTarget.querySelector('button');
    button.disabled = true;
    try {
      const data = await api('/api/settings/profile', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: document.getElementById('profile-name').value }) });
      currentUser.name = data.name;
      setCurrentUser(currentUser);
      notify(data.message);
    } catch (error) { document.getElementById('settings-alert').innerHTML = `<div class="notice notice-error mb-3">${escapeHtml(error.message)}</div>`; }
    finally { button.disabled = false; }
  });
}

initialize();
