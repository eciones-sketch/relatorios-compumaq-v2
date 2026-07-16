import Database from 'better-sqlite3';
import path from 'path';
import bcrypt from 'bcryptjs';

const DB_PATH = process.env.SQLITE_PATH || path.join(process.cwd(), 'data', 'compumaq.db');

let db: Database.Database | null = null;

function getDb(): Database.Database {
  if (!db) {
    const fs = require('fs');
    const dir = path.dirname(DB_PATH);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });

    db = new Database(DB_PATH);
    db.pragma('journal_mode = WAL');
    initDb(db);
  }
  return db;
}

function initDb(db: Database.Database) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS empresas (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      codigo TEXT UNIQUE NOT NULL,
      nome TEXT NOT NULL,
      cnpj TEXT,
      senha TEXT,
      fb_host TEXT NOT NULL DEFAULT '192.168.32.10',
      fb_port INTEGER NOT NULL DEFAULT 3050,
      fb_database TEXT NOT NULL DEFAULT 'TREINAMENTO',
      fb_user TEXT NOT NULL DEFAULT 'SYSDBA',
      fb_password TEXT NOT NULL DEFAULT 'masterkey',
      ativa INTEGER NOT NULL DEFAULT 1,
      created_at TEXT DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS usuarios (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      empresa_id INTEGER NOT NULL,
      nome TEXT NOT NULL,
      usuario TEXT,
      senha_hash TEXT NOT NULL,
      tipo TEXT NOT NULL DEFAULT 'empresa',
      ativo INTEGER NOT NULL DEFAULT 1,
      created_at TEXT DEFAULT (datetime('now')),
      FOREIGN KEY (empresa_id) REFERENCES empresas(id)
    );
  `);

  const columns = db.prepare(`PRAGMA table_info(empresas)`).all() as Array<{ name: string }>;
  if (!columns.some(column => column.name === 'senha')) {
    db.exec(`ALTER TABLE empresas ADD COLUMN senha TEXT`);
  }

  const userColumns = db.prepare(`PRAGMA table_info(usuarios)`).all() as Array<{ name: string }>;
  if (!userColumns.some(column => column.name === 'usuario')) {
    db.exec(`ALTER TABLE usuarios ADD COLUMN usuario TEXT`);
    db.exec(`UPDATE usuarios SET usuario = nome WHERE usuario IS NULL OR usuario = ''`);
  }

  const empresaCount = db.prepare('SELECT COUNT(*) as c FROM empresas').get() as { c: number };
  const empresaTreinamento = db.prepare(`SELECT id, senha FROM empresas WHERE codigo = '001'`).get() as { id: number; senha?: string | null } | undefined;
  if (empresaCount.c === 0) {
    const adminHash = bcrypt.hashSync('admin123', 10);
    const empresaHash = bcrypt.hashSync('001', 10);
    db.prepare(
      `INSERT INTO empresas (codigo, nome, cnpj, senha, fb_host, fb_port, fb_database, fb_user, fb_password)
       VALUES ('001', 'Empresa Treinamento', '00.000.000/0001-00', ?, '192.168.32.10', 3050, 'TREINAMENTO', 'SYSDBA', 'masterkey')`
    ).run(empresaHash);
    db.prepare(
      `INSERT INTO usuarios (empresa_id, nome, usuario, senha_hash, tipo) VALUES (1, 'Administrador', 'admin', ?, 'admin')`
    ).run(adminHash);
  } else if (empresaTreinamento && !empresaTreinamento.senha) {
    db.prepare(`UPDATE empresas SET senha = ? WHERE id = ?`).run(bcrypt.hashSync('001', 10), empresaTreinamento.id);
  }

  const usuarioCount = db.prepare('SELECT COUNT(*) as c FROM usuarios').get() as { c: number };
  const adminUsuario = db.prepare(`SELECT id FROM usuarios WHERE usuario = 'admin' AND tipo = 'admin'`).get() as { id: number } | undefined;
  const empresaUsuario = empresaTreinamento
    ? db.prepare(`SELECT id FROM usuarios WHERE empresa_id = ? AND usuario = '001'`).get(empresaTreinamento.id) as { id: number } | undefined
    : undefined;

  if (!adminUsuario) {
    const adminHash = bcrypt.hashSync('admin123', 10);
    db.prepare(
      `INSERT INTO usuarios (empresa_id, nome, usuario, senha_hash, tipo) VALUES (1, 'Administrador', 'admin', ?, 'admin')`
    ).run(adminHash);
  }

  if (usuarioCount.c === 0 && empresaTreinamento && !empresaUsuario) {
    db.prepare(
      `INSERT INTO usuarios (empresa_id, nome, usuario, senha_hash, tipo) VALUES (?, '001', '001', ?, 'empresa')`
    ).run(empresaTreinamento.id, bcrypt.hashSync('001', 10));
  }
}

export function findEmpresaByCodigo(codigo: string) {
  return getDb().prepare('SELECT * FROM empresas WHERE codigo = ? AND ativa = 1').get(codigo) as Record<string, unknown> | undefined;
}

export function findEmpresaByCnpj(cnpj: string) {
  return getDb().prepare('SELECT * FROM empresas WHERE cnpj = ? AND ativa = 1').get(cnpj) as Record<string, unknown> | undefined;
}

export function findUsuario(empresa_id: number, nome: string) {
  return getDb().prepare('SELECT * FROM usuarios WHERE empresa_id = ? AND usuario = ? AND ativo = 1').get(empresa_id, nome) as Record<string, unknown> | undefined;
}

export function listEmpresas() {
  return getDb().prepare('SELECT id, codigo, nome, cnpj, fb_host, fb_port, fb_database, fb_user, fb_password, ativa, created_at FROM empresas ORDER BY codigo').all();
}

export function createEmpresa(data: {
  codigo: string; nome: string; cnpj?: string | null; senha: string;
  fb_host: string; fb_port: number; fb_database: string; fb_user: string; fb_password: string;
}) {
  return getDb().prepare(
    `INSERT INTO empresas (codigo, nome, cnpj, senha, fb_host, fb_port, fb_database, fb_user, fb_password)
     VALUES (@codigo, @nome, @cnpj, @senha, @fb_host, @fb_port, @fb_database, @fb_user, @fb_password)`
  ).run(data);
}

export function updateEmpresa(id: number, data: Partial<{
  codigo: string; nome: string; cnpj: string | null; senha: string; fb_host: string; fb_port: number; fb_database: string; fb_user: string; fb_password: string; ativa: number;
}>) {
  const fields = Object.keys(data).map(k => `${k} = @${k}`).join(', ');
  return getDb().prepare(`UPDATE empresas SET ${fields} WHERE id = @id`).run({ ...data, id });
}

export function listAdminUsuarios() {
  return getDb().prepare(
    `SELECT id, nome, usuario, tipo, created_at
     FROM usuarios
     WHERE tipo = 'admin'
     ORDER BY created_at DESC, id DESC`
  ).all();
}

export function createAdminUsuario(data: {
  nome: string;
  usuario: string;
  senha_hash: string;
  tipo: 'admin';
}) {
  return getDb().prepare(
    `INSERT INTO usuarios (empresa_id, nome, usuario, senha_hash, tipo)
     VALUES (1, @nome, @usuario, @senha_hash, @tipo)`
  ).run(data);
}

export function updateAdminUsuario(id: number, data: Partial<{
  nome: string;
  usuario: string;
  senha_hash: string;
  tipo: 'admin';
}>) {
  const fields = Object.keys(data).map(k => `${k} = @${k}`).join(', ');
  return getDb().prepare(`UPDATE usuarios SET ${fields} WHERE id = @id AND tipo = 'admin'`).run({ ...data, id });
}

export function deleteAdminUsuario(id: number) {
  return getDb().prepare(`DELETE FROM usuarios WHERE id = ? AND tipo = 'admin'`).run(id);
}

export function findAdminUsuarioByNome(nome: string) {
  return getDb().prepare(
    `SELECT id, nome, usuario, tipo, created_at
     FROM usuarios
     WHERE usuario = ? AND tipo = 'admin'`
  ).get(nome) as Record<string, unknown> | undefined;
}

export function findAdminUsuarioById(id: number) {
  return getDb().prepare(
    `SELECT id, nome, usuario, tipo, created_at
     FROM usuarios
     WHERE id = ? AND tipo = 'admin'`
  ).get(id) as Record<string, unknown> | undefined;
}

export function verifyPassword(hash: string, password: string): boolean {
  return bcrypt.compareSync(password, hash);
}

export function hashPassword(password: string): string {
  return bcrypt.hashSync(password, 10);
}