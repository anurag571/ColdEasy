import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ORDER_LABELS, orderLabel } from './format';

function migrationSql(): string {
  const dir = join(process.cwd(), 'supabase/migrations');
  return readdirSync(dir)
    .filter((name) => name.endsWith('.sql'))
    .map((name) => readFileSync(join(dir, name), 'utf8'))
    .join('\n');
}

function quoted(list: string): string[] {
  return [...list.matchAll(/'([a-z0-9_]+)'/g)].map((match) => match[1]);
}

function statusValues(sql: string): string[] {
  const values = new Set<string>();
  for (const match of sql.matchAll(/create type public\.\w*status\w* as enum\s*\(([\s\S]*?)\)/gi)) {
    for (const value of quoted(match[1])) values.add(value);
  }
  for (const match of sql.matchAll(/alter type public\.\w*status\w* add value(?: if not exists)? '([a-z0-9_]+)'/gi)) {
    values.add(match[1]);
  }
  for (const match of sql.matchAll(/check \(status in \(([^)]+)\)\)/gi)) {
    for (const value of quoted(match[1])) values.add(value);
  }
  for (const match of sql.matchAll(/status in \(([^)]+)\)/gi)) {
    for (const value of quoted(match[1])) values.add(value);
  }
  return [...values].sort();
}

describe('status labels', () => {
  it('names every status value from the migrations', () => {
    const values = statusValues(migrationSql());
    expect(values.length).toBeGreaterThan(10);
    for (const value of values) {
      expect(ORDER_LABELS[value], value).toBeTruthy();
      expect(ORDER_LABELS[value]).not.toMatch(/_/);
    }
  });

  it('turns an unknown snake_case status into words', () => {
    expect(orderLabel('part_paid')).toBe('Part paid');
    expect(orderLabel('needs_attention')).toBe('Needs attention');
  });
});
