import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';

/**
 * Strip SQL comments (-- line comments and /* block comments * /) outside
 * single-quoted strings, double-quoted identifiers, and dollar-quoted blocks.
 */
function stripSqlComments(sql) {
  let out = '';
  let i = 0;
  const len = sql.length;

  while (i < len) {
    const ch = sql[i];
    const next = sql[i + 1];

    // Single-line comment
    if (ch === '-' && next === '-') {
      while (i < len && sql[i] !== '\n') i += 1;
      continue;
    }

    // Block comment
    if (ch === '/' && next === '*') {
      i += 2;
      let depth = 1;
      while (i < len && depth > 0) {
        if (sql[i] === '/' && sql[i + 1] === '*') {
          depth += 1;
          i += 2;
        } else if (sql[i] === '*' && sql[i + 1] === '/') {
          depth -= 1;
          i += 2;
        } else {
          i += 1;
        }
      }
      out += ' ';
      continue;
    }

    // Single-quoted literal
    if (ch === "'") {
      out += ch;
      i += 1;
      while (i < len) {
        out += sql[i];
        if (sql[i] === "'" && sql[i + 1] === "'") {
          out += sql[i + 1];
          i += 2;
          continue;
        }
        if (sql[i] === "'") {
          i += 1;
          break;
        }
        i += 1;
      }
      continue;
    }

    // Double-quoted identifier
    if (ch === '"') {
      out += ch;
      i += 1;
      while (i < len) {
        out += sql[i];
        if (sql[i] === '"' && sql[i + 1] === '"') {
          out += sql[i + 1];
          i += 2;
          continue;
        }
        if (sql[i] === '"') {
          i += 1;
          break;
        }
        i += 1;
      }
      continue;
    }

    // Dollar-quoted string ($tag$...$tag$)
    if (ch === '$') {
      const tagMatch = /^\$[A-Za-z_0-9]*\$/.exec(sql.slice(i));
      if (tagMatch) {
        const tag = tagMatch[0];
        const endIdx = sql.indexOf(tag, i + tag.length);
        if (endIdx !== -1) {
          out += sql.slice(i, endIdx + tag.length);
          i = endIdx + tag.length;
          continue;
        }
      }
    }

    out += ch;
    i += 1;
  }

  return out;
}

const destructiveChecks = [
  {
    name: 'DROP DATABASE',
    pattern: /\bDROP\s+DATABASE\b/i,
  },
  {
    name: 'DROP SCHEMA ... CASCADE',
    pattern: /\bDROP\s+SCHEMA\b[^;]*\bCASCADE\b/i,
  },
  {
    name: 'DROP TABLE',
    pattern: /\bDROP\s+TABLE\b/i,
  },
  {
    name: 'TRUNCATE',
    pattern: /\bTRUNCATE\b/i,
  },
  {
    name: 'unguarded ALTER TABLE ... DROP COLUMN (missing IF EXISTS)',
    pattern: /\bALTER\s+TABLE\b[^;]*\bDROP\s+COLUMN\s+(?!IF\s+EXISTS\b)/i,
  },
];

const migrationsDir = path.resolve('supabase/migrations');
const filenamePattern = /^(\d{14})_([a-z0-9_]+)\.sql$/;

const files = (await readdir(migrationsDir))
  .filter((file) => file.endsWith('.sql'))
  .sort();

if (files.length === 0) {
  console.error('No SQL migrations found in supabase/migrations.');
  process.exit(1);
}

const seenTimestamps = new Map();
let failed = false;

for (const file of files) {
  const match = filenamePattern.exec(file);
  if (!match) {
    console.error(
      `Invalid migration filename: ${file} (expected YYYYMMDDHHMMSS_snake_case.sql)`
    );
    failed = true;
    continue;
  }

  const [, timestamp] = match;
  if (seenTimestamps.has(timestamp)) {
    console.error(
      `Duplicate migration timestamp ${timestamp}: ${seenTimestamps.get(timestamp)} and ${file}`
    );
    failed = true;
  }
  seenTimestamps.set(timestamp, file);

  const sql = await readFile(path.join(migrationsDir, file), 'utf8');
  if (!sql.trim()) {
    console.error(`Empty migration: ${file}`);
    failed = true;
    continue;
  }

  const executableSql = stripSqlComments(sql);
  if (!executableSql.trim()) {
    console.error(`Migration contains only comments: ${file}`);
    failed = true;
    continue;
  }

  for (const check of destructiveChecks) {
    if (check.pattern.test(executableSql)) {
      console.error(`Destructive statement (${check.name}) found in ${file}.`);
      failed = true;
    }
  }
}

if (failed) {
  process.exit(1);
}

console.log(`Validated ${files.length} migration files (static checks only; no SQL executed).`);
