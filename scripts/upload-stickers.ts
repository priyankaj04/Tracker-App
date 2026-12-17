// Upload a folder of your own images as stickers, to YOUR Show Up account.
//
// Run it in a terminal (Mac), in the show-up folder:
//     npm run stickers:upload -- ~/Pictures/my-stickers
// It asks for the email and password you use in the app (the password is not
// shown while you type). It signs in exactly like the app does, with the
// public key from .env, so Supabase's security rules still apply: the files
// go into your own private folder and the rows belong to you.
//
// Each .png/.jpg/.jpeg/.webp/.heic in the folder is shrunk to at most 1080 px
// with macOS's built-in `sips` tool, then uploaded. PNGs stay PNG (keeps
// transparency); everything else becomes JPEG. Safe to run again: a file
// whose name is already a sticker title is skipped.
import { createClient } from '@supabase/supabase-js';
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { extname, join, resolve } from 'node:path';
import { createInterface } from 'node:readline';

const root = join(__dirname, '..');
if (existsSync(join(root, '.env'))) process.loadEnvFile(join(root, '.env'));
const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
const key = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;
if (!url || !key) throw new Error('.env needs EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_ANON_KEY');

const IMAGE = new Set(['.png', '.jpg', '.jpeg', '.webp', '.heic']);
const MAX = 1080;

/** Ask a question in the terminal. With `hidden`, typed characters are not echoed. */
function ask(question: string, hidden = false): Promise<string> {
  const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: true });
  if (hidden) {
    (rl as unknown as { _writeToOutput: (s: string) => void })._writeToOutput = (s: string) => {
      if (s.includes(question)) process.stdout.write(question);
    };
  }
  return new Promise((done) => rl.question(question, (answer) => { rl.close(); if (hidden) process.stdout.write('\n'); done(answer.trim()); }));
}

/** Shrink with sips (built into macOS) into `outDir`; returns the new file and whether it's a PNG. */
function shrink(file: string, outDir: string): { path: string; png: boolean } {
  const png = extname(file).toLowerCase() === '.png';
  const out = join(outDir, `${randomUUID()}.${png ? 'png' : 'jpg'}`);
  execFileSync('sips', ['-Z', String(MAX), '-s', 'format', png ? 'png' : 'jpeg', ...(png ? [] : ['-s', 'formatOptions', '85']), file, '--out', out], { stdio: 'ignore' });
  return { path: out, png };
}

async function main() {
  const arg = process.argv[2];
  if (!arg) throw new Error('Which folder? Example: npm run stickers:upload -- ~/Pictures/my-stickers');
  const folder = resolve(arg.replace(/^~(?=$|\/)/, homedir()));
  const files = readdirSync(folder).filter((f) => IMAGE.has(extname(f).toLowerCase())).sort();
  if (!files.length) throw new Error(`No .png, .jpg, .jpeg, .webp or .heic files in ${folder}`);
  console.log(`${files.length} image${files.length > 1 ? 's' : ''} found in ${folder}`);

  const supabase = createClient(url!, key!, { auth: { persistSession: false } });
  const email = process.env.SHOWUP_EMAIL || (await ask('Email you use in Show Up: '));
  const password = process.env.SHOWUP_PASSWORD || (await ask('Password: ', true));
  const { data: auth, error: authError } = await supabase.auth.signInWithPassword({ email, password });
  if (authError || !auth.user) throw new Error(`Sign-in failed: ${authError?.message ?? 'no user'}`);
  const uid = auth.user.id;

  const { data: existing, error: listError } = await supabase.from('stickers').select('title');
  if (listError) throw new Error(`Could not read your stickers (did you run 2_1.sql?): ${listError.message}`);
  const have = new Set((existing ?? []).map((r) => r.title));

  const work = mkdtempSync(join(tmpdir(), 'showup-stickers-'));
  let added = 0;
  try {
    for (const name of files) {
      const title = name.replace(/\.[a-z0-9]+$/i, '');
      if (have.has(title)) { console.log(`  skip  ${name} (already a sticker)`); continue; }
      const small = shrink(join(folder, name), work);
      const id = randomUUID();
      const path = `${uid}/${id}.${small.png ? 'png' : 'jpg'}`;
      const up = await supabase.storage.from('stickers').upload(path, readFileSync(small.path), {
        contentType: small.png ? 'image/png' : 'image/jpeg', upsert: false,
      });
      if (up.error) throw new Error(`Upload failed for ${name}: ${up.error.message}`);
      const { error } = await supabase.from('stickers').insert({ id, path, season: null, title, creator: null, license: 'personal', source_url: null });
      if (error) {
        await supabase.storage.from('stickers').remove([path]); // don't leave a file without a row
        throw new Error(`Saving ${name} failed: ${error.message}`);
      }
      added += 1;
      console.log(`  added ${name}`);
    }
  } finally {
    rmSync(work, { recursive: true, force: true });
    await supabase.auth.signOut();
  }
  console.log(`\nDone: ${added} added. Pull down on Home in the app to see them.`);
}

main().catch((e) => { console.error(`\n${e instanceof Error ? e.message : e}`); process.exit(1); });
