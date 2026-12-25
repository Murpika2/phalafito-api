/**
 * Restaura una copia de seguridad hecha con scripts/backup.ts.
 *
 *   npx tsx scripts/restore.ts backups/phalafito_2026-11-11_2000.dump --si
 *
 * ⚠️ REEMPLAZA todos los datos actuales (productos, ventas, usuarios...) por los de la copia.
 * Sin --si solo muestra qué haría. Si existe la carpeta de fotos de esa copia, también la restaura.
 */
import 'dotenv/config';
import { spawnSync } from 'child_process';
import { cpSync, existsSync, readFileSync } from 'fs';

const CONTAINER = process.env.BACKUP_CONTAINER ?? 'phalafito-db';

function containerRunning(): boolean {
  const r = spawnSync('docker', ['inspect', '-f', '{{.State.Running}}', CONTAINER], { encoding: 'utf8' });
  return r.status === 0 && r.stdout.trim() === 'true';
}

const file = process.argv[2];
const confirmed = process.argv.includes('--si');
if (!file || !existsSync(file)) {
  console.error('Uso: npx tsx scripts/restore.ts ruta/al/archivo.dump --si');
  process.exit(1);
}

const uploads = file.replace(/\.dump$/, '_uploads');
console.log(`Copia: ${file}`);
console.log(`Fotos: ${existsSync(uploads) ? uploads : '(no hay carpeta de fotos para esta copia)'}`);
if (!confirmed) {
  console.log('\nEsto REEMPLAZA todos los datos actuales. Para hacerlo, repite el comando agregando --si al final.');
  process.exit(0);
}

const args = ['--clean', '--if-exists', '--no-owner', '--single-transaction'];
let r;
if (containerRunning()) {
  const url = new URL(process.env.DATABASE_URL ?? 'postgresql://phalafito@localhost/phalafito');
  r = spawnSync('docker', ['exec', '-i', CONTAINER, 'pg_restore', ...args, '-U', decodeURIComponent(url.username), '-d', url.pathname.slice(1)], {
    input: readFileSync(file),
    encoding: 'utf8',
    maxBuffer: 1024 * 1024 * 1024,
  });
} else {
  if (!process.env.DATABASE_URL) throw new Error('Falta DATABASE_URL en el .env');
  const url = new URL(process.env.DATABASE_URL);
  url.searchParams.delete('schema');
  r = spawnSync('pg_restore', [...args, '-d', url.toString(), file], { encoding: 'utf8' });
}
if (r.status !== 0) {
  console.error('ERROR al restaurar:', (r.stderr || r.error?.message || '').trim());
  process.exit(1);
}
if (existsSync(uploads)) cpSync(uploads, 'uploads', { recursive: true });
console.log('Restaurado. Reinicia la API (npm run start:dev).');
