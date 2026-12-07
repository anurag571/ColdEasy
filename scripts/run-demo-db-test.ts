/**
 * Runs the demo pgTAP file with supabase/sql/demo-seed-functions.sql loaded
 * inside its transaction. The migration suite does not need those functions.
 */
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const functions = readFileSync('supabase/sql/demo-seed-functions.sql', 'utf8');
const test = readFileSync('scripts/demo-seed.test.sql', 'utf8');
if (!test.includes('-- {{demo-seed-functions}}')) {
  console.error('The demo database test is missing its function marker.');
  process.exit(1);
}
const sql = test.replace('-- {{demo-seed-functions}}', () => functions);

function databaseStamp(): string {
  return execFileSync(
    'docker',
    ['exec', '-i', 'supabase_db_coldeasy', 'psql', '-U', 'postgres', '-d', 'postgres', '-tA', '-c',
      "select environment || ' ' || coalesce(to_regprocedure('public.demo_clear(uuid)')::text, 'none') from app.settings"],
    { encoding: 'utf8' },
  ).trim();
}

const before = databaseStamp();
const output = execFileSync(
  'docker',
  ['exec', '-i', 'supabase_db_coldeasy', 'psql', '-U', 'postgres', '-d', 'postgres', '-v', 'ON_ERROR_STOP=1'],
  { input: sql, encoding: 'utf8' },
);
process.stdout.write(output);
if (/\bnot ok\b/.test(output) || !/\bok 11\b/.test(output)) {
  process.exit(1);
}

const after = databaseStamp();
if (before !== after) {
  console.error(`Demo test changed the database from "${before}" to "${after}"`);
  process.exit(1);
}
