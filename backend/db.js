const Database = require('better-sqlite3');
const path = require('path');
const bcrypt = require('bcryptjs');

const db = new Database(path.join(__dirname, 'xaviertech.db'));
db.pragma('journal_mode = WAL');

db.exec(`
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  password TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'customer',
  created_at TEXT DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS products (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  description TEXT NOT NULL,
  category TEXT NOT NULL,
  price REAL NOT NULL CHECK(price >= 0),
  stock INTEGER NOT NULL DEFAULT 0 CHECK(stock >= 0),
  image_url TEXT,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS orders (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  total REAL NOT NULL,
  status TEXT NOT NULL DEFAULT 'pago',
  created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY(user_id) REFERENCES users(id)
);

CREATE TABLE IF NOT EXISTS order_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id INTEGER NOT NULL,
  product_id INTEGER NOT NULL,
  quantity INTEGER NOT NULL,
  price REAL NOT NULL,
  FOREIGN KEY(order_id) REFERENCES orders(id),
  FOREIGN KEY(product_id) REFERENCES products(id)
);
`);

// Seed admin
const adminEmail = process.env.ADMIN_EMAIL || 'admin@xaviertech.com';
const adminPass = process.env.ADMIN_PASSWORD || 'Admin@123';
const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(adminEmail);
if (!existing) {
  const hash = bcrypt.hashSync(adminPass, 10);
  db.prepare('INSERT INTO users (name,email,password,role) VALUES (?,?,?,?)')
    .run('Administrador', adminEmail, hash, 'admin');
  console.log('✅ Admin criado:', adminEmail);
}

// Seed produtos (só se vazio)
const count = db.prepare('SELECT COUNT(*) as c FROM products').get().c;
if (count === 0) {
  const seed = [
    ['Notebook Pro X1', 'Intel i7, 16GB RAM, SSD 512GB, tela 14" Full HD.', 'Notebooks', 5499.90, 12,
      'https://images.unsplash.com/photo-1517336714731-489689fd1ca8?w=600'],
    ['Smartphone Galaxy Z', '6.4" AMOLED, 128GB, câmera 108MP, 5G.', 'Smartphones', 2899.00, 25,
      'https://images.unsplash.com/photo-1511707171634-5f897ff02aa9?w=600'],
    ['Fone Bluetooth XSound', 'Cancelamento de ruído, 30h bateria.', 'Áudio', 499.90, 40,
      'https://images.unsplash.com/photo-1505740420928-5e560c06d30e?w=600'],
    ['Smartwatch FitPro', 'Monitor cardíaco, GPS, à prova d\'água.', 'Wearables', 799.00, 18,
      'https://images.unsplash.com/photo-1523275335684-37898b6baf30?w=600'],
    ['Tablet Max 11"', '256GB, Wi-Fi 6, caneta inclusa.', 'Tablets', 3299.00, 8,
      'https://images.unsplash.com/photo-1544244015-0df4b3ffc6b0?w=600'],
    ['Mouse Gamer RGB', 'Sensor 16000 DPI, 8 botões programáveis.', 'Acessórios', 249.90, 50,
      'https://images.unsplash.com/photo-1527864550417-7fd91fc51a46?w=600']
  ];
  const stmt = db.prepare('INSERT INTO products (name,description,category,price,stock,image_url) VALUES (?,?,?,?,?,?)');
  seed.forEach(p => stmt.run(...p));
  console.log('✅ Produtos de exemplo inseridos:', seed.length);
}

module.exports = db;