// ============ ESTADO GLOBAL ============
const API = '/api';
let state = {
  token: localStorage.getItem('xt_token') || null,
  user: null,
  cart: JSON.parse(localStorage.getItem('xt_cart') || '[]'),
  products: []
};

// ============ HELPERS ============
const $ = sel => document.querySelector(sel);
const money = v => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

function toast(msg, type = '') {
  const el = $('#toast');
  el.textContent = msg;
  el.className = 'toast ' + type;
  el.style.display = 'block';
  clearTimeout(el._t);
  el._t = setTimeout(() => { el.style.display = 'none'; }, 3000);
}

async function api(path, opts = {}) {
  const headers = { 'Content-Type': 'application/json', ...(opts.headers || {}) };
  if (state.token) headers.Authorization = `Bearer ${state.token}`;
  const res = await fetch(API + path, { ...opts, headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Erro na requisição');
  return data;
}

function saveCart() {
  localStorage.setItem('xt_cart', JSON.stringify(state.cart));
  updateCartCount();
}

function updateCartCount() {
  const total = state.cart.reduce((s, i) => s + i.quantity, 0);
  $('#cartCount').textContent = total;
}

function logout() {
  localStorage.removeItem('xt_token');
  state.token = null; state.user = null;
  renderAuthArea();
  showView('home');
  toast('Sessão encerrada', 'success');
}

function renderAuthArea() {
  const area = $('#authArea');
  if (state.user) {
    area.innerHTML = `
      <span class="user-chip">👤 ${state.user.name.split(' ')[0]}</span>
      <button class="btn btn-outline" onclick="logout()">Sair</button>`;
    $('#adminLink').style.display = state.user.role === 'admin' ? '' : 'none';
  } else {
    area.innerHTML = `
      <button class="btn btn-outline" onclick="openAuth('login')">Entrar</button>
      <button class="btn btn-primary" onclick="openAuth('register')">Cadastrar</button>`;
    $('#adminLink').style.display = 'none';
  }
}

// ============ AUTH ============
let authMode = 'login';
function openAuth(mode) {
  authMode = mode;
  $('#authTitle').textContent = mode === 'login' ? 'Entrar' : 'Criar conta';
  $('#authSubmit').textContent = mode === 'login' ? 'Entrar' : 'Cadastrar';
  $('#nameField').style.display = mode === 'register' ? '' : 'none';
  $('#authError').style.display = 'none';
  $('#authForm').reset();
  $('#authModal').style.display = 'grid';
}
function closeAuth() { $('#authModal').style.display = 'none'; }

$('#authForm').addEventListener('submit', async e => {
  e.preventDefault();
  const err = $('#authError'); err.style.display = 'none';
  const body = {
    email: $('#authEmail').value.trim(),
    password: $('#authPassword').value
  };
  if (authMode === 'register') body.name = $('#authName