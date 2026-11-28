require('dotenv').config();
const express = require('express');
const cors = require('cors');
const path = require('path');
const bcrypt = require('bcryptjs');
const db = require('./db');
const { sign, authMiddleware, adminOnly } = require('./auth');

const app = express();
app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, '..', 'frontend')));

const isValidEmail = e => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e);

// ---------- AUTH ----------
app.post('/api/auth/register', (req, res) => {
  const { name, email, password } = req.body || {};
  if (!name || name.trim().length < 2) return res.status(400).json({ error: 'Nome inválido' });
  if (!isValidEmail(email)) return res.status(400).json({ error: 'E-mail inválido' });
  if (!password || password.length < 6) return res.status(400).json({ error: 'Senha deve ter ao menos 6 caracteres' });

  const exists = db.prepare('SELECT id FROM users WHERE email = ?').get(email);
  if (exists) return res.status(409).json({ error: 'E-mail já cadastrado' });

  const hash = bcrypt.hashSync(password, 10);
  const info = db.prepare('INSERT INTO users (name,email,password) VALUES (?,?,?)').run(name.trim(), email, hash);
  const user = { id: info.lastInsertRowid, name: name.trim(), email, role: 'customer' };
  res.status(201).json({ token: sign(user), user });
});

app.post('/api/auth/login', (req, res) => {
  const { email, password } = req.body || {};
  const user = db.prepare('SELECT * FROM users WHERE email = ?').get(email);
  if (!user || !bcrypt.compareSync(password || '', user.password)) {
    return res.status(401).json({ error: 'Credenciais inválidas' });
  }
  res.json({
    token: sign(user),
    user: { id: user.id, name: user.name, email: user.email, role: user.role }
  });
});

app.get('/api/auth/me', authMiddleware, (req, res) => {
  const u = db.prepare('SELECT id,name,email,role FROM users WHERE id = ?').get(req.user.id);
  if (!u) return res.status(404).json({ error: 'Usuário não encontrado' });
  res.json(u);
});

// ---------- PRODUCTS (público para listar, admin para CRUD) ----------
app.get('/api/products', (req, res) => {
  const list = db.prepare('SELECT * FROM products ORDER BY id DESC').all();
  res.json(list);
});

app.post('/api/products', authMiddleware, adminOnly, (req, res) => {
  const { name, description, category, price, stock, image_url } = req.body || {};
  if (!name || !description || !category) return res.status(400).json({ error: 'Nome, descrição e categoria são obrigatórios' });
  if (typeof price !== 'number' || price < 0) return res.status(400).json({ error: 'Preço inválido' });
  if (!Number.isInteger(stock) || stock < 0) return res.status(400).json({ error: 'Estoque inválido' });

  const info = db.prepare(
    'INSERT INTO products (name,description,category,price,stock,image_url) VALUES (?,?,?,?,?,?)'
  ).run(name.trim(), description.trim(), category.trim(), price, stock, image_url || '');
  res.status(201).json(db.prepare('SELECT * FROM products WHERE id = ?').get(info.lastInsertRowid));
});

app.put('/api/products/:id', authMiddleware, adminOnly, (req, res) => {
  const id = Number(req.params.id);
  const { name, description, category, price, stock, image_url } = req.body || {};
  if (!name || !description || !category) return res.status(400).json({ error: 'Nome, descrição e categoria são obrigatórios' });
  if (typeof price !== 'number' || price < 0) return res.status(400).json({ error: 'Preço inválido' });
  if (!Number.isInteger(stock) || stock < 0) return res.status(400).json({ error: 'Estoque inválido' });

  const info = db.prepare(
    `UPDATE products SET name=?, description=?, category=?, price=?, stock=?, image_url=? WHERE id=?`
  ).run(name.trim(), description.trim(), category.trim(), price, stock, image_url || '', id);
  if (info.changes === 0) return res.status(404).json({ error: 'Produto não encontrado' });
  res.json(db.prepare('SELECT * FROM products WHERE id = ?').get(id));
});

app.delete('/api/products/:id', authMiddleware, adminOnly, (req, res) => {
  const info = db.prepare('DELETE FROM products WHERE id = ?').run(Number(req.params.id));
  if (info.changes === 0) return res.status(404).json({ error: 'Produto não encontrado' });
  res.json({ ok: true });
});

// ---------- ORDERS ----------
app.post('/api/orders', authMiddleware, (req, res) => {
  const { items } = req.body || {};
  if (!Array.isArray(items) || items.length === 0) return res.status(400).json({ error: 'Carrinho vazio' });

  const tx = db.transaction(() => {
    let total = 0;
    const validated = [];
    for (const it of items) {
      const p = db.prepare('SELECT * FROM products WHERE id = ?').get(it.product_id);
      if (!p) throw new Error(`Produto ${it.product_id} não encontrado`);
      if (!Number.isInteger(it.quantity) || it.quantity < 1) throw new Error('Quantidade inválida');
      if (p.stock < it.quantity) throw new Error(`Estoque insuficiente para ${p.name}`);
      total += p.price * it.quantity;
      validated.push({ product_id: p.id, quantity: it.quantity, price: p.price });
    }
    const orderInfo = db.prepare('INSERT INTO orders (user_id,total,status) VALUES (?,?,?)')
      .run(req.user.id, total, 'pago'); // simulado
    const stmt = db.prepare('INSERT INTO order_items (order_id,product_id,quantity,price) VALUES (?,?,?,?)');
    const stockStmt = db.prepare('UPDATE products SET stock = stock - ? WHERE id = ?');
    for (const v of validated) {
      stmt.run(orderInfo.lastInsertRowid, v.product_id, v.quantity, v.price);
      stockStmt.run(v.quantity, v.product_id);
    }
    return orderInfo.lastInsertRowid;
  });

  try {
    const orderId = tx();
    res.status(201).json({ order_id: orderId, message: 'Pedido realizado com sucesso (pagamento simulado)' });
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

app.get('/api/orders', authMiddleware, (req, res) => {
  const rows = req.user.role === 'admin'
    ? db.prepare(`SELECT o.*, u.name as user_name FROM orders o JOIN users u ON u.id=o.user_id ORDER BY o.id DESC`).all()
    : db.prepare(`SELECT * FROM orders WHERE user_id=? ORDER BY id DESC`).all(req.user.id);
  res.json(rows);
});

app.get('/api/orders/:id/items', authMiddleware, (req, res) => {
  const order = db.prepare('SELECT * FROM orders WHERE id = ?').get(Number(req.params.id));
  if (!order) return res.status(404).json({ error: 'Pedido não encontrado' });
  if (req.user.role !== 'admin' && order.user_id !== req.user.id) return res.status(403).json({ error: 'Acesso negado' });
  const items = db.prepare(`
    SELECT oi.*, p.name FROM order_items oi JOIN products p ON p.id=oi.product_id WHERE oi.order_id = ?
  `).all(order.id);
  res.json({ order, items });
});

// ---------- DASHBOARD (admin) ----------
app.get('/api/dashboard', authMiddleware, adminOnly, (req, res) => {
  const revenue = db.prepare('SELECT COALESCE(SUM(total),0) as v FROM orders').get().v;
  const orders = db.prepare('SELECT COUNT(*) as c FROM orders').get().c;
  const customers = db.prepare("SELECT COUNT(*) as c FROM users WHERE role='customer'").get().c;
  const lowStock = db.prepare('SELECT name, stock FROM products WHERE stock < 10 ORDER BY stock ASC').all();
  const topProducts = db.prepare(`
    SELECT p.name, SUM(oi.quantity) as sold FROM order_items oi
    JOIN products p ON p.id=oi.product_id GROUP BY p.id ORDER BY sold DESC LIMIT 5
  `).all();
  res.json({ revenue, orders, customers, lowStock, topProducts });
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`🚀 XavierTech API em http://localhost:${PORT}`));