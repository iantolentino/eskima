// node test.js — smallest check that parsing and the critical audit rules still work.
const assert = require('assert');
const { parse, audit, improve, dialectOf } = require('./skills/eskima/viewer/eskima.js');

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

// ---- real-world dumps
const find = (fs, rule, col) => fs.find(x => x.rule === rule && (!col || x.column === col));

// pg_dump: keys and links added by ALTER TABLE ONLY, schema prefixes, multi-word types
const pg = `CREATE TABLE public.users (id bigint NOT NULL, created_at timestamp with time zone DEFAULT now() NOT NULL);
CREATE TABLE public.posts (id bigint NOT NULL, user_id bigint NOT NULL, author_id integer);
ALTER TABLE ONLY public.users ADD CONSTRAINT users_pkey PRIMARY KEY (id);
ALTER TABLE ONLY public.posts ADD CONSTRAINT posts_pkey PRIMARY KEY (id);
CREATE INDEX posts_user_id_idx ON public.posts USING btree (user_id);
ALTER TABLE ONLY public.posts ADD CONSTRAINT posts_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;
ALTER TABLE ONLY public.posts ADD CONSTRAINT posts_author_fkey FOREIGN KEY (author_id) REFERENCES public.users(id);`;
const pm = parse(pg), pf = audit(pm, dialectOf(pg));
assert.strictEqual(pm.tables[0].columns[1].type, 'timestamp with time zone');
assert(!find(pf, 'timestamp-type'));
assert.deepStrictEqual(pm.tables[1].fks.map(x => x.ref), ['public.users', 'public.users']);
assert(!find(pf, 'fk-not-indexed', 'user_id'));
assert.strictEqual(find(pf, 'fk-type-mismatch', 'author_id').level, 'critical'); // integer link to a bigint key overflows
assert.strictEqual(audit(parse(pg.replace('author_id integer', 'author_id numeric')), 'postgres').find(x => x.rule === 'fk-type-mismatch').level, 'warning');

// never shrink a column: a BIGINT link to a SERIAL key is fixed by widening the key, once
const wide = `CREATE TABLE c (id SERIAL PRIMARY KEY); CREATE TABLE o (id BIGINT PRIMARY KEY, c_id BIGINT NOT NULL REFERENCES c(id));`;
const wm = parse(wide), wf = audit(wm, 'postgres');
assert(!find(wf, 'fk-type-mismatch', 'c_id').auto);
const wr = improve(wide, wm, wf, wf.map(x => x.id), 'postgres');
assert(!/c_id TYPE INTEGER/.test(wr.migration) && wr.migration.includes('ALTER TABLE c ALTER COLUMN id TYPE BIGINT;'), wr.migration);
assert(!find(wr.after, 'fk-type-mismatch'));

// mysqldump (Laravel): sessions.user_id has no FK on purpose, so it is never auto-fixed
const my2 = `CREATE TABLE \`users\` (\`id\` bigint unsigned NOT NULL AUTO_INCREMENT, \`created_at\` timestamp NULL DEFAULT NULL, PRIMARY KEY (\`id\`)) ENGINE=InnoDB;
CREATE TABLE \`sessions\` (\`id\` varchar(255) NOT NULL, \`user_id\` bigint unsigned DEFAULT NULL, PRIMARY KEY (\`id\`), KEY \`s_u\` (\`user_id\`)) ENGINE=InnoDB;`;
const mm = parse(my2), mf = audit(mm, dialectOf(my2));
assert.strictEqual(dialectOf(my2), 'mysql');
assert(find(mf, 'implicit-relation', 'user_id') && !find(mf, 'implicit-relation', 'user_id').auto);
const mr = improve(my2, mm, mf, mf.filter(x => x.auto).map(x => x.id), 'mysql');
assert(mr.migration.includes("SET time_zone = '+00:00'") && mr.migration.includes('MODIFY COLUMN created_at DATETIME(3)'));
assert(!mr.migration.includes('FOREIGN KEY'));

// SQLite: dates are TEXT by design, and fixes must be SQLite syntax
const lite = `CREATE TABLE "folders" ("id" INTEGER PRIMARY KEY AUTOINCREMENT, "name" TEXT NOT NULL);
CREATE TABLE "notes" ("id" INTEGER PRIMARY KEY, "folder_id" INTEGER REFERENCES "folders"("id"), "created_at" TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);`;
const lm = parse(lite), lf = audit(lm, dialectOf(lite));
assert.strictEqual(dialectOf(lite), 'sqlite');
assert(!find(lf, 'date-as-string') && !find(lf, 'int-primary-key'));
const lr = improve(lite, lm, lf, lf.filter(x => x.auto).map(x => x.id), 'sqlite');
assert(lr.migration.includes('CREATE INDEX idx_notes_folder_id ON notes (folder_id);'));
assert(!/CONCURRENTLY|TIMESTAMPTZ|now\(\)/.test(lr.migration), lr.migration);

// development rules: each fires on the mistake and stays quiet on the correct version
const dev = `CREATE TABLE accounts (id BIGINT PRIMARY KEY, currency CHAR(3)) ENGINE=MyISAM DEFAULT CHARSET=utf8;
CREATE TABLE members (id BIGINT PRIMARY KEY, account_id BIGINT NOT NULL, email VARCHAR(255), password VARCHAR(32), password_hash VARCHAR(255),
  api_key VARCHAR(64), token_hash CHAR(64), card_number VARCHAR(19), card_last4 CHAR(4), is_admin CHAR(1), deleted_at DATETIME,
  UNIQUE KEY uq_email (email), UNIQUE KEY uq_token (token_hash), KEY k_acc (account_id), KEY k_acc_mail (account_id, email),
  FOREIGN KEY (account_id) REFERENCES accounts(id) ON DELETE SET NULL) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE payments (id BIGINT PRIMARY KEY, account_id BIGINT NOT NULL, amount DECIMAL(19,4), FOREIGN KEY (account_id) REFERENCES accounts(id) ON DELETE CASCADE) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;`;
const dm = parse(dev), df = audit(dm, dialectOf(dev));
const dh = (rule, table, col) => df.some(x => x.rule === rule && x.table === table && (col === undefined || x.column === col));
assert(dh('myisam-engine', 'accounts') && dh('utf8-not-utf8mb4', 'accounts') && !dh('utf8-not-utf8mb4', 'members'));
assert(dh('password-too-short', 'members', 'password') && !dh('password-too-short', 'members', 'password_hash'));
assert(dh('secret-in-column', 'members', 'api_key') && !dh('secret-in-column', 'members', 'token_hash'));
assert(dh('card-data-stored', 'members', 'card_number') && !dh('card-data-stored', 'members', 'card_last4'));
assert(dh('boolean-as-text', 'members', 'is_admin'));
assert(dh('soft-delete-unique', 'members', 'email') && dh('tenant-unique-scope', 'members', 'email') && !dh('tenant-unique-scope', 'members', 'token_hash'));
assert(dh('redundant-index', 'members', 'account_id'));
assert(dh('set-null-not-null', 'members', 'account_id') && dh('cascade-history', 'payments', 'account_id'));
assert(!dh('money-no-currency', 'payments')); // the parent account holds the currency
const dr = improve(dev, dm, df, df.filter(x => x.auto).map(x => x.id), 'mysql');
assert(dr.migration.includes('ALTER TABLE accounts ENGINE=InnoDB;') && dr.migration.includes('CONVERT TO CHARACTER SET utf8mb4'));
assert(!find(dr.after, 'myisam-engine') && !find(dr.after, 'utf8-not-utf8mb4'), 'fixed schema re-audits clean');

// PostgreSQL: text UUIDs become uuid; a partial unique index already respects soft deletes
const pgu = `CREATE TABLE docs (id CHAR(36) PRIMARY KEY, slug TEXT NOT NULL, deleted_at TIMESTAMPTZ, created_at TIMESTAMPTZ);
CREATE UNIQUE INDEX uq_docs_slug ON docs (slug) WHERE deleted_at IS NULL;`;
const um = parse(pgu), uf = audit(um, 'postgres');
assert(find(uf, 'uuid-as-text', 'id').auto && !find(uf, 'soft-delete-unique'));
assert(improve(pgu, um, uf, [find(uf, 'uuid-as-text', 'id').id], 'postgres').migration.includes('TYPE UUID USING id::uuid'));

// order: parents first; a cycle is listed last with the link to defer
const ord = require('./skills/eskima/viewer/eskima.js').order;
const om = parse(`CREATE TABLE items (id INT PRIMARY KEY, order_id INT REFERENCES orders(id));
CREATE TABLE orders (id INT PRIMARY KEY, customer_id INT REFERENCES customers(id), parent_id INT REFERENCES orders(id));
CREATE TABLE customers (id INT PRIMARY KEY, best_order_id INT REFERENCES vip(id));
CREATE TABLE vip (id INT PRIMARY KEY, customer_id INT REFERENCES customers(id));`);
const oo = ord(om);
const before = (a, b) => oo.order.indexOf(a) < oo.order.indexOf(b);
assert(oo.order.length === 4 && before('customers', 'vip') && before('customers', 'orders') && before('orders', 'items'), oo.order.join());
assert.deepStrictEqual(oo.cycles, [{ table: 'customers', cols: ['best_order_id'], ref: 'vip' }]); // only the link inside the cycle is deferred
const simple = ord(m); // the first schema: users -> orders -> order_items
assert(simple.order.indexOf('users') < simple.order.indexOf('public.orders') && simple.order.indexOf('public.orders') < simple.order.indexOf('order_items') && !simple.cycles.length, simple.order);

// mermaid: entities, keys and one-to-many links
const mm2 = require('./skills/eskima/viewer/eskima.js').mermaid(m);
assert(mm2.startsWith('erDiagram') && mm2.includes('public_orders {') && /bigint id PK/i.test(mm2) && mm2.includes('users ||--o{ public_orders : "user_id"'), mm2);

console.log('ok', f.length, 'findings,', r.steps.length, 'fixes applied,', r.after.length, 'findings left');
