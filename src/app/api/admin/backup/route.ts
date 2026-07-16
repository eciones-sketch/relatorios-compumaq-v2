import fs from 'fs';
import path from 'path';
import { execSync } from 'child_process';
import { NextRequest, NextResponse } from 'next/server';
import { ensureAdminApi } from '@/lib/auth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const BACKUP_DIR = '/mnt/clientes/backupdiarioclientes/compumaq/';
const SYSTEM_DIR = '/opt/relatorios-compumaq/';
const POSTGRES_HOST = process.env.PGHOST || '100.94.37.35';
const POSTGRES_PORT = process.env.PGPORT || '5432';
const POSTGRES_DATABASE = process.env.PGDATABASE || 'compumaq';
const POSTGRES_USER = process.env.PGUSER || 'suporte';
const POSTGRES_PASSWORD = process.env.PGPASSWORD || '#compumaq#2022@';

async function ensureAdmin() {
  const { response } = await ensureAdminApi();
  return response;
}

function ensureBackupDir() {
  fs.mkdirSync(BACKUP_DIR, { recursive: true });
}

function formatTimestamp(date: Date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  const hours = String(date.getHours()).padStart(2, '0');
  const minutes = String(date.getMinutes()).padStart(2, '0');
  const seconds = String(date.getSeconds()).padStart(2, '0');

  return `${year}${month}${day}-${hours}${minutes}${seconds}`;
}

function formatSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(2)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

function listBackups() {
  ensureBackupDir();

  return fs
    .readdirSync(BACKUP_DIR, { withFileTypes: true })
    .filter(entry => entry.isFile())
    .map(entry => {
      const fullPath = path.posix.join(BACKUP_DIR, entry.name);
      const stats = fs.statSync(fullPath);

      return {
        nome: entry.name,
        tamanho: formatSize(stats.size),
        tamanhoBytes: stats.size,
        criadoEm: stats.mtime.toISOString(),
        tipo: entry.name.startsWith('banco-') ? 'banco' : entry.name.startsWith('sistema-') ? 'sistema' : 'outro',
      };
    })
    .sort((a, b) => b.criadoEm.localeCompare(a.criadoEm));
}

function createDatabaseBackup() {
  ensureBackupDir();

  const fileName = `banco-${formatTimestamp(new Date())}.sql`;
  const destination = path.posix.join(BACKUP_DIR, fileName);
  const command = `pg_dump -h "${POSTGRES_HOST}" -p "${POSTGRES_PORT}" -U "${POSTGRES_USER}" -d "${POSTGRES_DATABASE}" -F p -f "${destination}"`;

  execSync(command, {
    stdio: 'pipe',
    env: {
      ...process.env,
      PGPASSWORD: POSTGRES_PASSWORD,
    },
  });

  const stats = fs.statSync(destination);
  return {
    arquivo: fileName,
    tamanho: formatSize(stats.size),
  };
}

function createSystemBackup() {
  ensureBackupDir();

  const fileName = `sistema-${formatTimestamp(new Date())}.tar.gz`;
  const destination = path.posix.join(BACKUP_DIR, fileName);

  const command = `tar -czf "${destination}" --exclude="node_modules" --exclude=".next/cache" -C "${SYSTEM_DIR}" .`;
  execSync(command, { stdio: 'pipe' });

  const stats = fs.statSync(destination);
  return {
    arquivo: fileName,
    tamanho: formatSize(stats.size),
  };
}

export async function GET() {
  const denied = await ensureAdmin();
  if (denied) return denied;

  try {
    const backups = listBackups();
    return NextResponse.json({ backups });
  } catch (error) {
    console.error('List backups error:', error);
    return NextResponse.json({ error: 'Erro ao listar backups' }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  const denied = await ensureAdmin();
  if (denied) return denied;

  try {
    const body = await request.json();
    const tipo = String(body?.tipo || '').trim();

    if (tipo !== 'banco' && tipo !== 'sistema') {
      return NextResponse.json({ error: 'Tipo de backup inválido' }, { status: 400 });
    }

    const result = tipo === 'banco' ? createDatabaseBackup() : createSystemBackup();

    return NextResponse.json({
      success: true,
      arquivo: result.arquivo,
      tamanho: result.tamanho,
    });
  } catch (error) {
    console.error('Create backup error:', error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Erro ao criar backup' },
      { status: 500 }
    );
  }
}