import { Pool } from 'pg';
import bcrypt from 'bcryptjs';
import Database from 'better-sqlite3';
import path from 'path';

const POSTGRES_CONFIG = {
  host: process.env.PGHOST || '177.23.184.74',
  port: Number(process.env.PGPORT || 5432),
  database: process.env.PGDATABASE || 'compumaq',
  user: process.env.PGUSER || 'suporte',
  password: process.env.PGPASSWORD || '#compumaq#2022@',
  ssl: process.env.PGSSL === 'true' ? { rejectUnauthorized: false } : undefined,
};

const SQLITE_PATH = process.env.SQLITE_PATH || path.join(process.cwd(), 'data', 'compumaq.db');

let pool: Pool | null = null;
let initPromise: Promise<void> | null = null;

function getPool() {
  if (!pool) {
    pool = new Pool(POSTGRES_CONFIG);
  }

  return pool;
}

async function tableExists(tableName: string) {
  const result = await getPool().query(
    `SELECT EXISTS (
       SELECT 1
       FROM information_schema.tables
       WHERE table_schema = 'public' AND table_name = $1
     ) AS exists`,
    [tableName]
  );

  return Boolean(result.rows[0]?.exists);
}

async function initPostgres() {
  if (!initPromise) {
    initPromise = (async () => {
      const client = await getPool().connect();
      try {
        await client.query('BEGIN');

        const empresaTable = (await tableExists('empresa_relatorios')) ? 'empresa_relatorios' : 'empresa_relatorios';
        const usuarioTable = (await tableExists('usuario_relatorios')) ? 'usuario_relatorios' : 'usuario_relatorios';

        await client.query(`
          CREATE TABLE IF NOT EXISTS ${empresaTable} (
            id SERIAL PRIMARY KEY,
            codigo VARCHAR(50) NOT NULL UNIQUE,
            nome VARCHAR(255) NOT NULL,
            cnpj VARCHAR(30),
            senha TEXT,
            fb_host VARCHAR(255) NOT NULL DEFAULT '192.168.32.10',
            fb_port INTEGER NOT NULL DEFAULT 3050,
            fb_database VARCHAR(255) NOT NULL DEFAULT 'TREINAMENTO',
            fb_user VARCHAR(255) NOT NULL DEFAULT 'SYSDBA',
            fb_password VARCHAR(255) NOT NULL DEFAULT 'masterkey',
            ativa INTEGER NOT NULL DEFAULT 1,
            created_at TIMESTAMP NOT NULL DEFAULT NOW()
          )
        `);

        await client.query(`
          CREATE TABLE IF NOT EXISTS ${usuarioTable} (
            id SERIAL PRIMARY KEY,
            empresa_id INTEGER NOT NULL REFERENCES ${empresaTable}(id) ON DELETE CASCADE,
            nome VARCHAR(255) NOT NULL,
            usuario VARCHAR(255),
            senha_hash TEXT NOT NULL,
            tipo VARCHAR(50) NOT NULL DEFAULT 'empresa',
            ativo INTEGER NOT NULL DEFAULT 1,
            created_at TIMESTAMP NOT NULL DEFAULT NOW()
          )
        `);

        const countResult = await client.query(`SELECT COUNT(*)::int AS c FROM ${empresaTable}`);
        if ((countResult.rows[0]?.c || 0) === 0) {
          const sqlite = new Database(SQLITE_PATH, { readonly: true });
          try {
            const empresas = sqlite.prepare(`
              SELECT id, codigo, nome, cnpj, senha, fb_host, fb_port, fb_database, fb_user, fb_password, ativa, created_at
              FROM empresas
              ORDER BY id
            `).all() as Array<Record<string, unknown>>;

            for (const empresa of empresas) {
              await client.query(
                `
                  INSERT INTO ${empresaTable} (id, codigo, nome, cnpj, senha, fb_host, fb_port, fb_database, fb_user, fb_password, ativa, created_at)
                  VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,COALESCE($12::timestamp, NOW()))
                  ON CONFLICT (codigo) DO NOTHING
                `,
                [
                  empresa.id,
                  empresa.codigo,
                  empresa.nome,
                  empresa.cnpj ?? null,
                  empresa.senha ?? null,
                  empresa.fb_host ?? '192.168.32.10',
                  empresa.fb_port ?? 3050,
                  empresa.fb_database ?? 'TREINAMENTO',
                  empresa.fb_user ?? 'SYSDBA',
                  empresa.fb_password ?? 'masterkey',
                  empresa.ativa ?? 1,
                  empresa.created_at ?? null,
                ]
              );
            }

            const usuarios = sqlite.prepare(`
              SELECT id, empresa_id, nome, usuario, senha_hash, tipo, ativo, created_at
              FROM usuarios
              ORDER BY id
            `).all() as Array<Record<string, unknown>>;

            for (const usuario of usuarios) {
              await client.query(
                `
                  INSERT INTO ${usuarioTable} (id, empresa_id, nome, usuario, senha_hash, tipo, ativo, created_at)
                  VALUES ($1,$2,$3,$4,$5,$6,$7,COALESCE($8::timestamp, NOW()))
                  ON CONFLICT (id) DO NOTHING
                `,
                [
                  usuario.id,
                  usuario.empresa_id,
                  usuario.nome,
                  usuario.usuario ?? null,
                  usuario.senha_hash,
                  usuario.tipo ?? 'empresa',
                  usuario.ativo ?? 1,
                  usuario.created_at ?? null,
                ]
              );
            }
          } finally {
            sqlite.close();
          }
        }

        const empresa001 = await client.query(`SELECT id, senha FROM ${empresaTable} WHERE codigo = '001' LIMIT 1`);
        const empresa001Exists = Number(empresa001.rowCount || 0) > 0;
        if (empresa001Exists && !empresa001.rows[0].senha) {
          await client.query(`UPDATE ${empresaTable} SET senha = $1 WHERE id = $2`, [
            bcrypt.hashSync('001', 10),
            empresa001.rows[0].id,
          ]);
        }

        const adminUser = await client.query(
          `SELECT id FROM ${usuarioTable} WHERE usuario = 'admin' AND tipo = 'admin' LIMIT 1`
        );
        if (Number(adminUser.rowCount || 0) === 0 && empresa001Exists) {
          await client.query(
            `INSERT INTO ${usuarioTable} (empresa_id, nome, usuario, senha_hash, tipo, ativo)
             VALUES ($1, 'Administrador', 'admin', $2, 'admin', 1)`,
            [empresa001.rows[0].id, bcrypt.hashSync('admin123', 10)]
          );
        }

        await client.query(`SELECT setval(pg_get_serial_sequence('${empresaTable}', 'id'), COALESCE((SELECT MAX(id) FROM ${empresaTable}), 1), true)`);
        await client.query(`SELECT setval(pg_get_serial_sequence('${usuarioTable}', 'id'), COALESCE((SELECT MAX(id) FROM ${usuarioTable}), 1), true)`);

        await client.query('COMMIT');
      } catch (error) {
        await client.query('ROLLBACK');
        throw error;
      } finally {
        client.release();
      }
    })();
  }

  return initPromise;
}

export async function ensurePostgresReady() {
  await initPostgres();
}

export async function findEmpresaByCodigoPg(codigo: string) {
  await ensurePostgresReady();
  const result = await getPool().query(
    `SELECT * FROM empresa_relatorios WHERE codigo = $1 AND ativa = 1 LIMIT 1`,
    [codigo]
  );
  return result.rows[0] as Record<string, unknown> | undefined;
}

export async function findEmpresaByCnpjPg(cnpj: string) {
  await ensurePostgresReady();
  const result = await getPool().query(
    `SELECT * FROM empresa_relatorios WHERE cnpj = $1 AND ativa = 1 LIMIT 1`,
    [cnpj]
  );
  return result.rows[0] as Record<string, unknown> | undefined;
}

export async function findUsuarioPg(empresaId: number, usuario: string) {
  await ensurePostgresReady();
  const result = await getPool().query(
    `SELECT * FROM usuario_relatorios WHERE empresa_id = $1 AND usuario = $2 AND ativo = 1 LIMIT 1`,
    [empresaId, usuario]
  );
  return result.rows[0] as Record<string, unknown> | undefined;
}

export async function findAdminUsuarioByLoginPg(usuario: string) {
  await ensurePostgresReady();
  const result = await getPool().query(
    `SELECT * FROM usuario_relatorios WHERE usuario = $1 AND tipo = 'admin' AND ativo = 1 LIMIT 1`,
    [usuario]
  );
  return result.rows[0] as Record<string, unknown> | undefined;
}

export async function findEmpresaByIdPg(id: number) {
  await ensurePostgresReady();
  const result = await getPool().query(
    `SELECT * FROM empresa_relatorios WHERE id = $1 AND ativa = 1 LIMIT 1`,
    [id]
  );
  return result.rows[0] as Record<string, unknown> | undefined;
}

export async function listEmpresasPg() {
  await ensurePostgresReady();
  const result = await getPool().query(
    `SELECT id, codigo, nome, cnpj, fb_host, fb_port, fb_database, fb_user, fb_password, ativa, created_at
     FROM empresa_relatorios
     ORDER BY codigo`
  );
  return result.rows;
}

export async function createEmpresaPg(data: {
  codigo: string;
  nome: string;
  cnpj?: string | null;
  senha: string;
  fb_host: string;
  fb_port: number;
  fb_database: string;
  fb_user: string;
  fb_password: string;
}) {
  await ensurePostgresReady();
  return getPool().query(
    `INSERT INTO empresa_relatorios (codigo, nome, cnpj, senha, fb_host, fb_port, fb_database, fb_user, fb_password)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
    [
      data.codigo,
      data.nome,
      data.cnpj ?? null,
      data.senha,
      data.fb_host,
      data.fb_port,
      data.fb_database,
      data.fb_user,
      data.fb_password,
    ]
  );
}

export async function updateEmpresaPg(
  id: number,
  data: Partial<{
    codigo: string;
    nome: string;
    cnpj: string | null;
    senha: string;
    fb_host: string;
    fb_port: number;
    fb_database: string;
    fb_user: string;
    fb_password: string;
    ativa: number;
  }>
) {
  await ensurePostgresReady();
  const entries = Object.entries(data).filter(([, value]) => value !== undefined);
  if (entries.length === 0) {
    return { rowCount: 0 };
  }

  const setters = entries.map(([key], index) => `${key} = $${index + 1}`);
  const values = entries.map(([, value]) => value);
  const result = await getPool().query(
    `UPDATE empresa_relatorios SET ${setters.join(', ')} WHERE id = $${entries.length + 1}`,
    [...values, id]
  );
  return result;
}

export async function listAdminUsuariosPg() {
  await ensurePostgresReady();
  const result = await getPool().query(
    `SELECT id, nome, usuario, tipo, created_at
     FROM usuario_relatorios
     WHERE tipo = 'admin'
     ORDER BY created_at DESC, id DESC`
  );
  return result.rows;
}

export async function createAdminUsuarioPg(data: {
  nome: string;
  usuario: string;
  senha_hash: string;
  tipo: 'admin';
}) {
  await ensurePostgresReady();
  const empresa = await findEmpresaByCodigoPg('001');
  const empresaId = Number(empresa?.id || 1);
  return getPool().query(
    `INSERT INTO usuario_relatorios (empresa_id, nome, usuario, senha_hash, tipo, ativo)
     VALUES ($1,$2,$3,$4,$5,1)`,
    [empresaId, data.nome, data.usuario, data.senha_hash, data.tipo]
  );
}

export async function updateAdminUsuarioPg(
  id: number,
  data: Partial<{
    nome: string;
    usuario: string;
    senha_hash: string;
    tipo: 'admin';
  }>
) {
  await ensurePostgresReady();
  const entries = Object.entries(data).filter(([, value]) => value !== undefined);
  if (entries.length === 0) {
    return { rowCount: 0 };
  }

  const setters = entries.map(([key], index) => `${key} = $${index + 1}`);
  const values = entries.map(([, value]) => value);
  const result = await getPool().query(
    `UPDATE usuario_relatorios SET ${setters.join(', ')} WHERE id = $${entries.length + 1} AND tipo = 'admin'`,
    [...values, id]
  );
  return result;
}

export async function deleteAdminUsuarioPg(id: number) {
  await ensurePostgresReady();
  return getPool().query(`DELETE FROM usuario_relatorios WHERE id = $1 AND tipo = 'admin'`, [id]);
}

export async function findAdminUsuarioByNomePg(usuario: string) {
  await ensurePostgresReady();
  const result = await getPool().query(
    `SELECT id, nome, usuario, tipo, created_at
     FROM usuario_relatorios
     WHERE usuario = $1 AND tipo = 'admin'
     LIMIT 1`,
    [usuario]
  );
  return result.rows[0] as Record<string, unknown> | undefined;
}

export async function findAdminUsuarioByIdPg(id: number) {
  await ensurePostgresReady();
  const result = await getPool().query(
    `SELECT id, nome, usuario, tipo, created_at
     FROM usuario_relatorios
     WHERE id = $1 AND tipo = 'admin'
     LIMIT 1`,
    [id]
  );
  return result.rows[0] as Record<string, unknown> | undefined;
}