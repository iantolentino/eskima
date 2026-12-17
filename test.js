// node test.js — smallest check that parsing and the critical audit rules still work.
const assert = require('assert');
const { parse, audit, improve } = require('./skills/eskima/viewer/eskima.js');

const sql = `
-- mysql + postgres flavoured on purpose
CREATE TABLE \`users\` (
  \`id\` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  \`email\` VARCHAR(255) NOT NULL,
  \`created_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (\`id\`),
  UNIQUE KEY \`uq_email\` (\`email\`)
) ENGINE=InnoDB;
CREATE TABLE public.orders (
  id serial PRIMARY KEY,
  user_id int NOT NULL,
  total float,
  shipped_at varchar(20),
  coupon_id int,
  CONSTRAINT fk_u FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);
CREATE TABLE order_items (order_id int REFERENCES orders, sku text, qty int CHECK (qty > 0));
CREATE INDEX ON order_items (order_id);
ALTER TABLE order_items ADD COLUMN note text, ADD CONSTRAINT x FOREIGN KEY (sku) REFERENCES products(sku);
`;

const m = parse(sql);
const t = n => m.tables.find(x => x.name === n);
assert.deepStrictEqual(m.tables.map(x => x.name), ['users', 'public.orders', 'order_items']);
assert.deepStrictEqual(t('users').pk, ['id']);
assert.strictEqual(t('users').columns[0].type, 'BIGINT UNSIGNED');
assert.strictEqual(t('public.orders').fks[0].ref, 'users');
assert.strictEqual(t('public.orders').fks[0].onDelete, 'CASCADE');
assert.deepStrictEqual(t('order_items').fks[0].refCols, ['id']); // inferred from orders PK
assert.strictEqual(t('order_items').columns.length, 4);           // CHECK skipped, ALTER ADD COLUMN kept

const f = audit(m);
const has = (rule, col) => f.some(x => x.rule === rule && (!col || x.column === col));
assert(has('float-money', 'total'));
assert(has('date-as-string', 'shipped_at'));
assert(has('fk-type-mismatch', 'user_id'));   // int vs bigint unsigned
assert(has('fk-not-indexed', 'user_id'));
assert(!has('fk-not-indexed', 'order_id'));   // CREATE INDEX covers it
assert(has('no-primary-key'));
assert(has('fk-missing-table', 'sku'));
assert(has('implicit-relation', 'coupon_id'));
assert(has('int-primary-key', 'id'));
assert.strictEqual(f[0].level, 'critical');

assert.strictEqual(parse(JSON.stringify(m)).tables.length, 3); // JSON round-trip

// fixer: apply every auto-fix, the patched schema must parse and lose those findings
const auto = f.filter(x => x.auto);
assert(auto.some(x => x.rule === 'float-money') && !f.find(x => x.rule === 'fk-missing-table').auto);
const r = improve(sql, m, f, auto.map(x => x.id), 'postgres');
assert(r.schema.includes('-- mysql + postgres flavoured on purpose'));    // comments survive
assert(r.schema.includes('CHECK (qty > 0)'));                            // checks survive
assert(/total NUMERIC\(19,4\)/.test(r.schema));
assert(/shipped_at TIMESTAMPTZ/.test(r.schema));
assert(/\(\s*id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,/.test(r.schema)); // order_items got a key
assert(r.migration.includes('ALTER TABLE public.orders ALTER COLUMN total TYPE NUMERIC(19,4);'));
const left = new Set(r.after.map(x => x.id));
for (const x of auto) assert(!left.has(x.id) || x.rule === 'implicit-relation', 'still present: ' + x.id);
assert.strictEqual(parse(r.schema).tables.length, 3);
const my = improve(sql, m, f, auto.map(x => x.id), 'mysql');
assert(my.migration.includes('MODIFY COLUMN total DECIMAL(19,4)'));
console.log('ok', f.length, 'findings,', r.steps.length, 'fixes applied,', r.after.length, 'findings left');
