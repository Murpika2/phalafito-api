/**
 * Copia de seguridad de la base de datos y de las fotos subidas.
 *
 *   npx tsx scripts/backup.ts
 *
 * - Guarda en ./backups un archivo phalafito_AAAA-MM-DD_HHmm.dump (formato de pg_dump)
 *   y una copia de la carpeta uploads (las fotos que no están en Cloudinary).
 * - Usa el contenedor de Docker "phalafito-db" si está corriendo (docker compose);
 *   si no, usa pg_dump instalado en el equipo con DATABASE_URL.
 * - Conserva las últimas BACKUP_KEEP copias (14 por defecto) y borra las más viejas.
 * - BACKUP_DIR cambia la carpeta (por ejemplo, una carpeta de Google Drive o un disco externo).
 */
import 'dotenv/config';
import { spawn, spawnSync } from 'child_process';
import { createWriteStream, cpSync, existsSync, mkdirSync, readdirSync, renameSync, rmSync, statSync } from 'fs';
import { join, resolve } from 'path';

const CONTAINER = process.env.BACKUP_CONTAINER ?? 'phalafito-db';
const DIR = resolve(process.env.BACKUP_DIR ?? 'backups');
const KEEP = Math.max(1, Number(process.env.BACKUP_KEEP ?? 14));

function stamp(d = new Date()) {
  // Hora de Colombia, para que el nombre coincida con el reloj de la tienda
  const local = new Date(d.getTime() - 5 * 3600_000).toISOString();
  return `${local.slice(0, 10)}_${local.slice(11, 13)}${local.slice(14, 16)}${local.slice(17, 19)}`;
}

function containerRunning(): boolean {
  const r = spawnSync('docker', ['inspect', '-f', '{{.State.Running}}', CONTAINER], { encoding: 'utf8' });
  return r.status === 0 && r.stdout.trim() === 'true';
}

/** pg_dump en formato "custom" (comprimido, se restaura con pg_restore) */
function dumpCommand(): [string, string[]] {
  if (containerRunning()) {
    // Dentro del contenedor el usuario y la base son los de docker-compose.yml
    const url = new URL(process.env.DATABASE_URL ?? 'postgresql://phalafito@localhost/phalafito');
    return ['docker', ['exec', CONTAINER, 'pg_dump', '-U', decodeURIComponent(url.username), '-d', url.pathname.slice(1), '-Fc']];
  }
  if (!process.env.DATABASE_URL) throw new Error('Falta DATABASE_URL en el .env');
  const url = new URL(process.env.DATABASE_URL);
  url.searchParams.delete('schema'); // parámetro de Prisma que pg_dump no entiende
  return ['pg_dump', ['-Fc', '-d', url.toString()]];
}

function dump(file: string): Promise<void> {
  const [cmd, args] = dumpCommand();
  const out = createWriteStream(file);
  const child = spawn(cmd, args, { stdio: ['ignore', 'pipe', 'pipe'] });
  let err = '';
  child.stderr.on('data', (d) => (err += d));
  child.stdout.pipe(out);
  // Espera a que pg_dump termine Y a que el archivo quede escrito por completo en el disco
  const written = new Promise<void>((ok, fail) => {
    out.on('finish', ok);
    out.on('error', fail);
  });
  const exited = new Promise<void>((ok, fail) => {
    child.on('error', (e) => fail(new Error(`No se pudo ejecutar ${cmd}: ${e.message}`)));
    child.on('close', (code) => (code === 0 ? ok() : fail(new Error(`${cmd} terminó con error ${code}: ${err.trim()}`))));
  });
  return Promise.all([exited, written]).then(() => undefined);
}

function prune() {
  const dumps = readdirSync(DIR).filter((f) => /^phalafito_.*\.dump$/.test(f)).sort();
  for (const f of dumps.slice(0, Math.max(0, dumps.length - KEEP))) {
    rmSync(join(DIR, f));
    const uploads = join(DIR, f.replace(/\.dump$/, '_uploads'));
    if (existsSync(uploads)) rmSync(uploads, { recursive: true });
    console.log(`  borrada copia vieja: ${f}`);
  }
}

async function main() {
  mkdirSync(DIR, { recursive: true });
  const name = `phalafito_${stamp()}`;
  const file = join(DIR, `${name}.dump`);
  // Se escribe en un archivo temporal: una copia fallida nunca reemplaza ni deja un archivo vacío
  const tmp = `${file}.tmp`;
  try {
    await dump(tmp);
    const size = statSync(tmp).size;
    if (size < 1024) throw new Error(`La copia quedó vacía (${size} bytes); revisa la conexión a la base`);
    renameSync(tmp, file);
    console.log(`Base de datos: ${file} (${(size / 1024).toFixed(0)} KB)`);
  } finally {
    if (existsSync(tmp)) rmSync(tmp);
  }

  if (existsSync('uploads')) {
    const dest = join(DIR, `${name}_uploads`);
    cpSync('uploads', dest, { recursive: true });
    console.log(`Fotos: ${dest} (${readdirSync(dest).length} archivos)`);
  }

  prune();
  console.log(`Listo. Se conservan las últimas ${KEEP} copias en ${DIR}`);
}

main().catch((e) => {
  console.error('ERROR en la copia de seguridad:', (e as Error).message);
  process.exit(1);
});
