// Eskima core: SQL DDL / JSON schema parser, auditor and fixer.
// Browser: <script src="eskima.js"> exposes window.Eskima.
// Node:    node eskima.js schema.sql [--json]   (exit 1 when critical findings exist)
(function () {
  // ponytail: names may be quoted but not contain spaces; enough for real-world DDL dumps.
  const N = '([\\w$.`"\\[\\]]+)';
  const unq = s => s.replace(/[`"\[\]]/g, '');
  const list = s => s.split(',').map(c => unq(c.trim().split(/[\s(]/)[0])).filter(Boolean);
  const hide = (o, k, v) => Object.defineProperty(o, k, { value: v, writable: true, enumerable: false });
  const TYPE_RE = /^\w+(?:\s+(?:varying|precision|unsigned|zerofill))*(?:\s*\([^)]*\))?(?:\s+(?:unsigned|zerofill|with(?:out)?\s+time\s+zone))*(?:\s*\[\])?/i;

  // Split on `sep` at paren depth 0, ignoring quoted text and $$ bodies.
  // Returns [{ text, at }] where `at` is the offset of the trimmed text in the original source.
  function splitTop(s, sep, base = 0) {
    const out = [];
    let depth = 0, q = null, start = 0;
    const push = end => {
      const raw = s.slice(start, end), text = raw.trim();
      if (text) out.push({ text, at: base + start + raw.length - raw.trimStart().length });
    };
    for (let i = 0; i < s.length; i++) {
      const c = s[i];
      if (q) { if (s.startsWith(q, i)) { i += q.length - 1; q = null; } continue; }
      if (s.startsWith('$$', i)) { q = '$$'; i++; continue; }
      if (c === "'" || c === '"' || c === '`') q = c;
      else if (c === '(') depth++;
      else if (c === ')') depth--;
      else if (c === sep && depth === 0) { push(i); start = i + 1; }
    }
    push(s.length);
    return out;
  }

  // Index of the ')' matching an already-consumed '(' just before i.
  function closeParen(s, i) {
    let d = 1, q = null;
    for (; i < s.length; i++) {
      const c = s[i];
      if (q) { if (c === q) q = null; }
      else if (c === "'" || c === '"' || c === '`') q = c;
      else if (c === '(') d++;
      else if (c === ')' && !--d) return i;
    }
    return s.length;
  }

  const fk = (cols, ref, refCols, text) => ({
    cols, ref: unq(ref), refCols: refCols ? list(refCols) : [],
    onDelete: ((text.match(/on\s+delete\s+(cascade|set\s+null|set\s+default|restrict|no\s+action)/i) || [])[1] || '').toUpperCase(),
  });

  function column(t, d, at) {
    const m = d.match(/^(`[^`]+`|"[^"]+"|\[[^\]]+\]|[\w$]+)\s+([\s\S]*)$/);
    if (!m) return;
    const rest = m[2], restAt = at + d.length - rest.length;
    const rawType = ((rest.match(TYPE_RE) || [''])[0]).replace(/\s+$/, '');
    const col = {
      name: unq(m[1]),
      type: rawType.replace(/\s+/g, ' '),
      nullable: !/\bnot\s+null\b|\bprimary\s+key\b/i.test(rest),
      unique: /\bunique\b/i.test(rest),
      auto: /auto_increment|\bidentity\b|^(?:big|small)?serial\b/i.test(rest),
      default: (rest.match(/\bdefault\s+('(?:[^']|'')*'|\([^)]*\)|[^\s,]+)/i) || [])[1] || '',
    };
    hide(col, 'at', rawType ? [restAt, restAt + rawType.length] : null); // where the type sits in the source
    t.columns.push(col);
    if (/\bprimary\s+key\b/i.test(rest)) t.pk.push(col.name);
    if (col.unique) t.indexes.push({ cols: [col.name], unique: true });
    const r = rest.match(new RegExp(`\\breferences\\s+${N}\\s*(?:\\(([^)]*)\\))?`, 'i'));
    if (r) t.fks.push(fk([col.name], r[1], r[2], rest));
  }

  function def(t, d, at) {
    let m;
    d = d.replace(/^constraint\s+\S+\s+/i, '');
    if ((m = d.match(/^primary\s+key\s*\(([^)]*)\)/i))) t.pk.push(...list(m[1]));
    else if ((m = d.match(new RegExp(`^foreign\\s+key\\s*(?:${N}\\s*)?\\(([^)]*)\\)\\s*references\\s+${N}\\s*(?:\\(([^)]*)\\))?`, 'i'))))
      t.fks.push(fk(list(m[2]), m[3], m[4], d));
    else if ((m = d.match(/^unique\b\s*(?:key|index)?\s*(?:[\w$`"]+\s*)?\(([^)]*)\)/i))) t.indexes.push({ cols: list(m[1]), unique: true });
    else if ((m = d.match(/^(?:fulltext\s+|spatial\s+)?(?:key|index)\b\s*(?:[\w$`"]+\s*)?(?:using\s+\w+\s*)?\(([^)]*)\)/i))) t.indexes.push({ cols: list(m[1]), unique: false });
    else if (/^(check|exclude|period|like)\b/i.test(d)) return;
    else column(t, d, at);
  }

  // MySQL table options: ENGINE=..., [DEFAULT] CHARSET=... / CONVERT TO CHARACTER SET ...
  function options(t, s) {
    const e = s.match(/\bengine\s*=?\s*(\w+)/i), c = s.match(/\b(?:charset|character\s+set)\s*=?\s*(\w+)/i);
    if (e) hide(t, 'engine', e[1].toLowerCase());
    if (c) hide(t, 'charset', c[1].toLowerCase());
  }

  function parse(text) {
    if (/^\s*[\[{]/.test(text)) {
      const j = JSON.parse(text);
      return finish(Array.isArray(j) ? j : j.tables || []);
    }
    // Blank comments out with spaces so every offset still points into the original text.
    const sql = text.replace(/\/\*[\s\S]*?\*\/|--[^\n]*/g, s => s.replace(/[^\n]/g, ' '));
    const tables = {};
    const get = n => (tables[unq(n)] ||= { name: unq(n), columns: [], pk: [], fks: [], indexes: [] });
    for (const { text: st, at } of splitTop(sql, ';')) {
      let m;
      if ((m = st.match(new RegExp(`^create\\s+(?:or\\s+replace\\s+)?(?:(?:global|local)\\s+)?(?:temp(?:orary)?\\s+|unlogged\\s+)?table\\s+(?:if\\s+not\\s+exists\\s+)?${N}\\s*\\(`, 'i')))) {
        const t = get(m[1]), start = m[0].length, close = closeParen(st, start);
        const defs = splitTop(st.slice(start, close), ',', at + start);
        options(t, st.slice(close + 1));
        const last = defs[defs.length - 1];
        hide(t, 'open', at + start);                                  // just after "CREATE TABLE x ("
        hide(t, 'end', last ? last.at + last.text.length : at + start); // end of the last definition
        defs.forEach(d => def(t, d.text, d.at));
      } else if ((m = st.match(new RegExp(`^create\\s+(unique\\s+)?index\\s+(?:concurrently\\s+)?(?:if\\s+not\\s+exists\\s+)?(?:${N}\\s+)?on\\s+(?:only\\s+)?${N}\\s*(?:using\\s+\\w+\\s*)?\\(`, 'i')))) {
        const start = m[0].length, close = closeParen(st, start);
        get(m[3]).indexes.push({ cols: list(st.slice(start, close)), unique: !!m[1], partial: /\bwhere\b/i.test(st.slice(close + 1)) });
      } else if ((m = st.match(new RegExp(`^alter\\s+table\\s+(?:only\\s+)?(?:if\\s+exists\\s+)?${N}\\s+`, 'i')))) {
        const t = get(m[1]);
        options(t, st.slice(m[0].length));
        splitTop(st.slice(m[0].length), ',', at + m[0].length).forEach(({ text: a, at: pa }) => {
          const d = a.replace(/^add\s+(?:column\s+)?(?:if\s+not\s+exists\s+)?/i, '');
          if (d !== a) def(t, d, pa + a.length - d.length); // ponytail: only ADD is tracked; DROP/ALTER/RENAME are ignored
        });
      }
    }
    return finish(Object.values(tables));
  }

  // Fill defaults, mark PK columns, resolve FK targets (exact name, then without schema prefix).
  function finish(tables) {
    for (const t of tables) {
      t.columns ||= []; t.pk ||= []; t.fks ||= []; t.indexes ||= [];
      for (const c of t.columns) {
        if (c.pk && !t.pk.includes(c.name)) t.pk.push(c.name);
        c.pk = t.pk.includes(c.name);
        if (c.pk) c.nullable = false;
        c.nullable ??= true; c.type ||= ''; c.default ??= '';
      }
    }
    const full = new Map(tables.map(t => [t.name.toLowerCase(), t]));
    const short = new Map(tables.map(t => [t.name.split('.').pop().toLowerCase(), t]));
    for (const t of tables) for (const f of t.fks) {
      f.refCols ||= [];
      const r = full.get(f.ref.toLowerCase()) || short.get(f.ref.split('.').pop().toLowerCase());
      if (r) { f.ref = r.name; if (!f.refCols.length) f.refCols = [...r.pk]; }
      f.missing = !r;
    }
    return { tables };
  }

  const dialectOf = text => /`|\bauto_increment\b|\bengine\s*=|\bunsigned\b/i.test(text) ? 'mysql'
    : /\bautoincrement\b|\bwithout\s+rowid\b|\bpragma\b/i.test(text) ? 'sqlite' : 'postgres';

  // ---------- rules: the single source for severity, wording and what can be fixed automatically ----------
  const RULES = {
    'no-primary-key': { level: 'critical', title: 'Missing primary key', checks: 'A table has no PRIMARY KEY.', why: 'Rows cannot be addressed one by one. Updates and deletes can hit the wrong rows, replication and most ORMs need a key, and duplicates cannot be stopped.', auto: 'Adds an id BIGINT identity / auto-increment primary key.' },
    'fk-missing-table': { level: 'critical', title: 'Links to a table that does not exist', checks: 'A FOREIGN KEY points at a table that is not in the schema.', why: 'The schema cannot be created as written, or the link silently protects nothing.', auto: '' },
    'fk-missing-column': { level: 'critical', title: 'Links to a column that does not exist', checks: 'A FOREIGN KEY uses or points at a column that does not exist.', why: 'The constraint fails to create, so nothing stops broken links.', auto: '' },
    'fk-type-mismatch': { level: 'critical', title: 'Linked columns have different types', checks: 'A foreign key column has a different type, size or sign than the column it points to. Critical on MySQL (the key cannot be created) and when the link column is smaller than the key; a warning otherwise.', why: 'MySQL refuses to create the constraint; PostgreSQL joins skip indexes. When the parent grows past the smaller type, inserts start failing.', auto: 'Changes the column to the same type as the column it points to.' },
    'float-money': { level: 'critical', title: 'Money stored as a floating-point number', checks: 'A money-like column (price, amount, total, cost, balance, fee, tax…) is FLOAT, DOUBLE or REAL.', why: 'Floating-point numbers cannot store most decimals exactly, so totals drift by fractions of a cent and reports stop matching.', auto: 'Changes the type to DECIMAL / NUMERIC(19,4).' },
    'date-as-string': { level: 'critical', title: 'Date stored as text', checks: 'A date-like column (…_at, …_date, birthday) is CHAR, VARCHAR or TEXT. Skipped for SQLite, which stores dates as text by design.', why: 'Nothing stops invalid dates, sorting is alphabetical, date maths and time zones are impossible, and range queries cannot use indexes.', auto: 'Changes the type to DATE or TIMESTAMPTZ / DATETIME and converts the values.' },
    'int-primary-key': { level: 'warning', title: 'ID column will run out of numbers', checks: 'An auto-increment primary key is INT, SMALLINT or similar instead of BIGINT.', why: 'A 32-bit key stops at about 2.1 billion. Busy tables reach that, and widening the key later means rewriting the table and every table that links to it.', auto: 'Widens the key and every column that links to it to BIGINT.' },
    'fk-not-indexed': { level: 'warning', title: 'Link column has no index', checks: 'A foreign key column is not the first column of any index (skipped for MySQL, which indexes foreign keys itself).', why: 'Joins and parent deletes scan the whole child table. PostgreSQL and SQLite do not create these indexes for you.', auto: 'Creates an index on the column.' },
    'implicit-relation': { level: 'warning', title: 'Looks like a link but is not enforced', checks: 'A column named …_id has no FOREIGN KEY.', why: 'Rows can point at records that do not exist, and orphans pile up when parents are deleted.', auto: '' },
    'multi-value-column': { level: 'warning', title: 'List of values in one column', checks: 'A column named …_ids or …_list stores several values as text or JSON.', why: 'No integrity, no index, and every query has to split strings. It breaks first normal form.', auto: '' },
    'reserved-word': { level: 'warning', title: 'Name is a reserved SQL word', checks: 'A table or column is named user, order, group, key and similar.', why: 'Every query must quote the name, and tools and ORMs break on it.', auto: '' },
    'wide-table': { level: 'warning', title: 'Too many columns', checks: 'A table has more than 50 columns.', why: 'Wide rows are slow to read and lock, and usually hide several things in one table.', auto: '' },
    'no-audit-timestamps': { level: 'info', title: 'No created / updated time', checks: 'A table has no created_at column.', why: 'You cannot tell when a row appeared, debug problems, sync data or back-fill by time.', auto: 'Adds created_at and updated_at.' },
    'fk-no-on-delete': { level: 'info', title: 'No rule for what happens on delete', checks: 'A FOREIGN KEY has no ON DELETE clause.', why: 'The default blocks deletes. Choose on purpose: CASCADE, RESTRICT or SET NULL. Never cascade money or audit history.', auto: '' },
    'likely-unique': { level: 'info', title: 'Should probably be unique', checks: 'email, username, slug or sku has no unique index.', why: 'Duplicates creep in and logins or lookups return the wrong row.', auto: 'Creates a unique index.' },
    'enum-type': { level: 'info', title: 'ENUM is hard to extend', checks: 'A column uses the ENUM type.', why: 'Adding a value needs a schema change, which can rewrite the table.', auto: '' },
    'timestamp-type': { level: 'info', title: 'TIMESTAMP type has limits', checks: 'A column uses TIMESTAMP without a time zone.', why: 'MySQL TIMESTAMP stops on 19 January 2038; PostgreSQL timestamp loses the time zone.', auto: 'Changes the type to TIMESTAMPTZ (PostgreSQL) or DATETIME(3) (MySQL).' },
    'duplicate-index': { level: 'info', title: 'Duplicate index', checks: 'Two indexes cover exactly the same columns.', why: 'Every write pays for both; one is wasted.', auto: '' },
    'card-data-stored': { level: 'critical', title: 'Card number or CVV stored', checks: 'A column is named like a card number or security code (card_number, cc_number, cvv, cvc, pan).', why: 'Card rules (PCI DSS) forbid storing the CVV at all, and card numbers must stay with the payment provider. A leak of this table is a reportable breach.', auto: '' },
    'password-too-short': { level: 'critical', title: 'Password column too short for a hash', checks: 'A password column is CHAR or VARCHAR shorter than 60, the length of a bcrypt hash.', why: 'A hash does not fit, so the column almost certainly holds plain-text passwords, or hashes get cut off and nobody can log in.', auto: '' },
    'set-null-not-null': { level: 'critical', title: 'ON DELETE SET NULL on a NOT NULL column', checks: 'A foreign key says ON DELETE SET NULL but its column is NOT NULL.', why: 'Deleting the parent row tries to write NULL where NULL is not allowed, so the delete fails with an error.', auto: '' },
    'utf8-not-utf8mb4': { level: 'critical', title: 'Text cannot store emoji and some languages', checks: 'A MySQL table uses the utf8 (utf8mb3) character set instead of utf8mb4.', why: 'MySQL utf8 holds only 3 bytes per character. Emoji and some Asian characters make inserts fail, or are silently cut off when strict mode is off.', auto: 'Converts the table to utf8mb4.' },
    'myisam-engine': { level: 'warning', title: 'Table uses the MyISAM engine', checks: 'A MySQL table uses ENGINE=MyISAM.', why: 'MyISAM has no transactions, no foreign keys and no crash recovery, and locks the whole table on every write.', auto: 'Switches the table to InnoDB.' },
    'secret-in-column': { level: 'warning', title: 'Secret stored as plain text', checks: 'A column holds an API key, access or refresh token, client secret or private key (and is not named …_hash or …_encrypted).', why: 'Anyone who reads a backup or the table can act as your users or your app. Store a hash of tokens and encrypt keys you must read back.', auto: '' },
    'uuid-as-text': { level: 'warning', title: 'UUID stored as text', checks: 'A UUID column is CHAR(36) or VARCHAR(36). A warning on PostgreSQL, which has a uuid type; a suggestion on MySQL.', why: 'Text UUIDs take more than twice the space of the binary form, so indexes are larger and slower, and nothing checks the value is a valid UUID.', auto: 'PostgreSQL: changes the type to uuid.' },
    'boolean-as-text': { level: 'warning', title: 'Yes / no flag stored as text', checks: 'A column named is_…, has_…, can_… or allow_… is CHAR, VARCHAR or TEXT.', why: "'Y', 'yes', 'true' and '1' all mean the same thing but compare differently, so filters miss rows.", auto: '' },
    'soft-delete-unique': { level: 'warning', title: 'Unique index blocks re-creating deleted rows', checks: 'A table has deleted_at (soft delete) and a unique index that does not take it into account.', why: 'A soft-deleted row keeps its value, so a user who deletes an account cannot sign up again with the same email or slug.', auto: '' },
    'tenant-unique-scope': { level: 'warning', title: 'Unique across all customers, not within one', checks: 'A multi-tenant table (tenant_id, organization_id, account_id, workspace_id…) has a unique index without that column.', why: 'Two customers cannot use the same slug, email or code, and the error tells one customer the other one exists.', auto: '' },
    'cascade-history': { level: 'warning', title: 'Deleting a parent erases money or audit history', checks: 'A payments, invoices, transactions, orders, refunds or audit log table uses ON DELETE CASCADE.', why: 'Deleting a customer or account silently deletes financial records and history you are often required to keep.', auto: '' },
    'redundant-index': { level: 'info', title: 'Index already covered by another', checks: 'A non-unique index is the first columns of a longer index on the same table.', why: 'The longer index already serves those queries. The extra one slows every write and takes space.', auto: '' },
    'too-many-indexes': { level: 'info', title: 'Many indexes on one table', checks: 'A table has more than 10 indexes.', why: 'Every insert and update must change every index. Check which ones your queries really use.', auto: '' },
    'money-no-currency': { level: 'info', title: 'Amount without a currency', checks: 'A table stores amounts (price, total, amount…) but has no currency column.', why: 'Adding a second currency later means guessing which rows were in which currency.', auto: '' },
    'mixed-naming': { level: 'info', title: 'Inconsistent naming style', checks: 'Column names mix camelCase and snake_case.', why: 'People guess names wrong and queries break.', auto: '' },
  };
  const RESERVED = new Set('user order group key table select where from index check column default references desc limit range rank role position values comment'.split(' '));
  const LEVELS = { critical: 0, warning: 1, info: 2 };
  const my2bool = d => d === 'mysql' ? 'Use BOOLEAN (TINYINT(1)) NOT NULL DEFAULT 0, after mapping the old values.' : 'Use BOOLEAN NOT NULL DEFAULT false, after mapping the old values.';
  const base = type => type.toLowerCase().split(/[\s(\[]/)[0];
  const canon = type => {
    const b = { serial: 'integer', int: 'integer', int4: 'integer', bigserial: 'bigint', int8: 'bigint', smallserial: 'smallint', int2: 'smallint' }[base(type)] || base(type);
    return b + (/unsigned/i.test(type) ? ' unsigned' : '');
  };
  const colOf = (t, n) => t.columns.find(c => c.name.toLowerCase() === String(n).toLowerCase());
  const shortName = n => n.split('.').pop();

  // users_id / user_id -> users; category_id -> categories
  function guessTarget(tables, colName) {
    const b = colName.replace(/_id$/i, '').toLowerCase();
    const names = [b, b + 's', b + 'es', b.replace(/y$/, 'ies')];
    return tables.find(t => names.includes(shortName(t.name).toLowerCase()) && t.pk.length === 1);
  }

  // dialect: 'mysql' skips fk-not-indexed (InnoDB indexes foreign keys itself);
  // 'sqlite' skips the type rules that do not apply there and cannot ALTER column types or keys.
  const SQLITE_BY_HAND = new Set(['no-primary-key', 'fk-type-mismatch', 'float-money']);
  const RANK = { tinyint: 1, smallint: 2, mediumint: 3, integer: 4, bigint: 5 };
  function audit({ tables }, dialect) {
    const out = [], sq = dialect === 'sqlite';
    const add = (rule, table, column, msg, fix = '', auto = false, level = RULES[rule].level) =>
      out.push({ id: `${rule}|${table}|${column}`, level, rule, table, column, msg, fix, auto: !!auto && !(sq && SQLITE_BY_HAND.has(rule)) });
    const byName = new Map(tables.map(t => [t.name, t]));
    const leads = (t, cols) => [t.pk, ...t.indexes.map(i => i.cols)].some(ix => cols.every((c, i) => (ix[i] || '').toLowerCase() === c.toLowerCase()));
    let camel = 0, snake = 0;

    for (const t of tables) {
      const T = t.name;
      if (!t.pk.length) add('no-primary-key', T, '', 'Table has no primary key: rows cannot be addressed reliably, replication/ORMs/updates break.', `Add a surrogate key, e.g. id BIGINT PRIMARY KEY (auto-increment/identity) or a UUIDv7.`, !colOf(t, 'id'));
      if (t.pk.length === 1) {
        const c = colOf(t, t.pk[0]);
        if (!sq && c && c.auto && /^(int|integer|int4|serial|mediumint|smallint|tinyint|smallserial)$/.test(base(c.type))) // SQLite INTEGER keys are 64-bit
          add('int-primary-key', T, c.name, `Auto-increment ${c.type} key overflows at ~2.1B (signed int) or less; big systems hit this.`, `Use BIGINT (or BIGSERIAL / GENERATED ... AS IDENTITY on bigint).`, true);
      }
      if (t.columns.length > 50) add('wide-table', T, '', `${t.columns.length} columns: wide tables are slow to scan and hard to migrate.`, 'Split rarely-used or 1:1 optional groups into side tables.');
      if (t.columns.length && !t.columns.some(c => /^(created|inserted)_?(at|on|date|time)$/i.test(c.name)))
        add('no-audit-timestamps', T, '', 'No created_at / updated_at columns: no way to debug, sync, or backfill by time.', 'Add created_at and updated_at (timestamp, UTC, NOT NULL DEFAULT now).', !colOf(t, 'created_at'));

      if (dialect === 'mysql' && /^utf8(mb3)?$/.test(t.charset || ''))
        add('utf8-not-utf8mb4', T, '', `Character set ${t.charset} stores at most 3 bytes per character: emoji and some languages fail to insert.`, 'ALTER TABLE ... CONVERT TO CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;', true);
      if (t.engine === 'myisam') add('myisam-engine', T, '', 'MyISAM: no transactions, no foreign keys, no crash recovery, table-level locks.', 'ALTER TABLE ... ENGINE=InnoDB;', true);
      const uniques = t.indexes.filter(i => i.unique && i.cols.length && !i.partial); // a partial index (WHERE deleted_at IS NULL) is already scoped
      const deleted = t.columns.find(c => /^(deleted_at|is_deleted|deleted|archived_at)$/i.test(c.name));
      if (deleted) for (const u of uniques) if (!u.cols.some(c => c.toLowerCase() === deleted.name.toLowerCase()))
        add('soft-delete-unique', T, u.cols.join(', '), `Unique (${u.cols.join(', ')}) also counts soft-deleted rows: a deleted ${u.cols.join(', ')} can never be used again.`,
          dialect === 'postgres' ? `Make it partial: CREATE UNIQUE INDEX ... ON ${T} (${u.cols.join(', ')}) WHERE ${deleted.name} IS NULL;` : `Add ${deleted.name} to the unique index, or move deleted rows to an archive table.`);
      const tenant = t.columns.find(c => /^(tenant|organization|organisation|org|account|workspace|company|team)_id$/i.test(c.name));
      // only values people choose (emails, slugs, codes): hashes, tokens and provider references are unique everywhere by design
      if (tenant) for (const u of uniques) if (u.cols.every(c => /(email|username|slug|name|handle|code|sku|title|subdomain|number|label)$/i.test(c) && !/(hash|token|key|ref)/i.test(c)))
        add('tenant-unique-scope', T, u.cols.join(', '), `Unique (${u.cols.join(', ')}) applies across every ${tenant.name}: two customers cannot share a value.`, `If values only need to be unique per customer, use UNIQUE (${tenant.name}, ${u.cols.join(', ')}).`);
      if (t.indexes.length > 10) add('too-many-indexes', T, '', `${t.indexes.length} indexes: every write updates all of them.`, 'Drop the ones no query uses (check pg_stat_user_indexes or sys.schema_unused_indexes).');
      const money = t.columns.filter(c => /(price|amount|total|cost|balance|salary|fee|payment|revenue)/i.test(c.name) && !/(rate|percent|count|qty|quantity|_id$)/i.test(c.name) && /^(decimal|numeric|money|int|integer|bigint|float|double|real)/.test(base(c.type)));
      const parentHas = t.fks.some(f => byName.get(f.ref)?.columns.some(c => /currency/i.test(c.name))); // line items take the currency of their order
      if (money.length && !t.columns.some(c => /currency/i.test(c.name)) && !parentHas)
        add('money-no-currency', T, money[0].name, `${money.map(c => c.name).join(', ')} stored without a currency column.`, 'Add currency CHAR(3) NOT NULL (ISO 4217, e.g. USD) next to the amounts.');

      const seen = new Map();
      for (const ix of [t.pk, ...t.indexes.map(i => i.cols)].filter(x => x.length)) {
        const k = ix.join(',').toLowerCase();
        if (seen.has(k)) add('duplicate-index', T, k, `Index on (${k}) is defined more than once: wasted writes and storage.`, 'Drop the duplicate.');
        seen.set(k, 1);
      }
      const all = [t.pk, ...t.indexes.map(i => i.cols)].filter(x => x.length).map(x => x.map(c => c.toLowerCase()));
      for (const ix of t.indexes.filter(i => !i.unique && i.cols.length)) {
        const a = ix.cols.map(c => c.toLowerCase()), by = all.find(b => b.length > a.length && a.every((c, i) => b[i] === c));
        if (by) add('redundant-index', T, ix.cols.join(', '), `Index (${ix.cols.join(', ')}) is covered by (${by.join(', ')}): wasted writes and storage.`, 'Drop the shorter index (keep it only if a foreign key on MySQL needs it).');
      }

      for (const f of t.fks) {
        const cols = f.cols.join(', ');
        if (f.missing) { add('fk-missing-table', T, cols, `Foreign key references "${f.ref}", which is not in the schema.`, `Create ${f.ref} or fix the reference.`); continue; }
        const r = byName.get(f.ref);
        f.cols.forEach((cn, i) => {
          const c = colOf(t, cn), rc = colOf(r, f.refCols[i] || '');
          if (!c) add('fk-missing-column', T, cn, `Foreign key column ${cn} does not exist.`);
          if (!rc) add('fk-missing-column', T, cn, `Referenced column ${f.ref}.${f.refCols[i] || '?'} does not exist.`);
          else if (c && canon(c.type) !== canon(rc.type)) {
            const [a, b] = [canon(c.type), canon(rc.type)].map(x => RANK[x.split(' ')[0]] || 0), smaller = a && b && a < b;
            const why = dialect === 'mysql' ? 'MySQL refuses to create this foreign key.'
              : smaller ? `once ${f.ref} ids pass the ${c.type} limit, inserts here start failing.` : 'joins need a type conversion and may skip indexes.';
            add('fk-type-mismatch', T, cn, `${cn} is ${c.type} but ${f.ref}.${rc.name} is ${rc.type}: ${why}`, smaller ? `Make ${cn} the same type as ${f.ref}.${rc.name} (${rc.type}).`
                : `Make both columns the same type, usually by widening ${f.ref}.${rc.name}. Never shrink ${cn} without checking its values fit.`,
              smaller, dialect === 'mysql' || smaller ? 'critical' : 'warning'); // automatic only when it widens: shrinking can lose data
          }
        });
        if (dialect !== 'mysql' && !leads(t, f.cols))
          add('fk-not-indexed', T, cols, `Foreign key (${cols}) has no index: joins and ON DELETE checks on ${f.ref} do full scans (${sq ? 'SQLite' : 'PostgreSQL'} does not index foreign keys by itself).`, `CREATE INDEX idx_${shortName(T)}_${f.cols.join('_')} ON ${T} (${cols});`, true);
        if (f.onDelete === 'SET NULL' && f.cols.some(cn => colOf(t, cn) && !colOf(t, cn).nullable))
          add('set-null-not-null', T, cols, `ON DELETE SET NULL on NOT NULL (${cols}): deleting a ${f.ref} row fails with an error.`, 'Make the column nullable, or use ON DELETE RESTRICT / CASCADE.');
        if (f.onDelete === 'CASCADE' && /^(payments?|invoices?|transactions?|ledger(_entries)?|audit_?logs?|audits?|orders?|charges?|refunds?|payouts?)$/i.test(shortName(T)))
          add('cascade-history', T, cols, `Deleting a ${f.ref} row deletes its ${shortName(T)}: financial or audit records disappear.`, 'Use ON DELETE RESTRICT and soft-delete or anonymise the parent instead.');
        if (!f.onDelete) add('fk-no-on-delete', T, cols, `No ON DELETE rule for → ${f.ref}: decide explicitly (RESTRICT, CASCADE, SET NULL).`);
      }

      const fkCols = new Set(t.fks.flatMap(f => f.cols.map(c => c.toLowerCase())));
      for (const c of t.columns) {
        const n = c.name, b = base(c.type);
        if (/[a-z][A-Z]/.test(n)) camel++; else if (n.includes('_')) snake++;
        if (/(price|amount|total|cost|balance|salary|fee|tax|payment|revenue|money)/i.test(n) && /^(float|double|real|float4|float8)$/.test(b))
          add('float-money', T, n, `Money stored as ${c.type}: binary floats round (0.1 + 0.2 ≠ 0.3), totals drift.`, `Use DECIMAL(19,4) / NUMERIC, or integer minor units (cents).`, true);
        if (!sq && /(_at|_on|_date|_time|^date|birthday|dob)$/i.test(n) && /^(char|varchar|text|nvarchar|string|character)$/.test(b))
          add('date-as-string', T, n, `Date/time stored as ${c.type}: no validation, wrong sorting, no date math, no index range scans.`, 'Use DATE / TIMESTAMP (store UTC).', true);
        if (/_id$/i.test(n) && !c.pk && !fkCols.has(n.toLowerCase())) {
          const target = guessTarget(tables, n);
          // fixed by hand: adding the key changes what deleting a parent does, and fails if orphan rows exist
          add('implicit-relation', T, n, `${n} looks like a reference but has no FOREIGN KEY: orphans and dangling ids will accumulate.`,
            (target ? `Decide what deleting a ${target.name} row should do, remove orphans, then add FOREIGN KEY (${n}) REFERENCES ${target.name} (${target.pk[0]}) ON DELETE <CASCADE | SET NULL | RESTRICT>.` : 'Add a FOREIGN KEY constraint (or document it as an external/system id).')
            + ' Leave it unlinked if the app deletes parents on purpose (sessions, logs).');
        }
        if (/(_ids|_list|_csv)$/i.test(n) && /^(char|varchar|text|nvarchar|json|jsonb|string)$/.test(b))
          add('multi-value-column', T, n, `${n} stores a list in one column (breaks 1NF): no FK integrity, no index, painful queries.`, 'Use a junction table (parent_id, child_id) with a composite primary key.');
        const len = +((c.type.match(/\((\d+)/) || [])[1] || 0), text = /^(char|varchar|text|nvarchar|nchar|string|character|tinytext)$/.test(b);
        if (/^(cvv2?|cvc|card_?(number|num|no|cvv|cvc)|cc_?(number|num|no)|credit_?card(_number)?|pan)$/i.test(n))
          add('card-data-stored', T, n, `${n} looks like card data: storing a CVV is never allowed, and card numbers belong with the payment provider.`, 'Remove the column. Keep the provider token and the last 4 digits only.');
        if (/^(user_?)?(password|passwd|pwd|pass)$/i.test(n) && /^(char|varchar|nvarchar|character)$/.test(b) && len && len < 60)
          add('password-too-short', T, n, `${n} is ${c.type}: too short for a bcrypt or argon2 hash, so passwords are likely stored as plain text.`, 'Store only a hash: password_hash VARCHAR(255), written with bcrypt or argon2.');
        if (/(api_?key|secret|access_?token|refresh_?token|auth_?token|private_?key|client_?secret)$/i.test(n) && !/(hash|digest|encrypted|_enc|prefix|last4|hint)/i.test(n) && text)
          add('secret-in-column', T, n, `${n} keeps a secret in plain text: a leaked backup gives away working credentials.`, 'Store a SHA-256 hash of tokens (compare hashes on login), or encrypt keys the app must read back.');
        if (!sq && (/(^|_)(uuid|guid)$/i.test(n) || /(^id|_id)$/i.test(n)) && /^(char|varchar|character)$/.test(b) && len === 36)
          add('uuid-as-text', T, n, `UUID stored as ${c.type}: 36 bytes instead of 16, bigger and slower indexes, no validation.`, dialect === 'mysql' ? 'Use BINARY(16) with UUID_TO_BIN(), or keep CHAR(36) if the app needs the text form.' : 'Use the uuid type.', dialect === 'postgres', dialect === 'mysql' ? 'info' : 'warning');
        if (/^(is|has|can|should|allow|allows)_/i.test(n) && text)
          add('boolean-as-text', T, n, `${n} is a yes/no flag stored as ${c.type}: 'Y', 'yes' and '1' compare differently.`, my2bool(dialect));
        if (RESERVED.has(n.toLowerCase())) add('reserved-word', T, n, `Column name "${n}" is a reserved word: every query must quote it.`, 'Rename (e.g. sort_order, user_id, group_name).');
        if (b === 'enum') add('enum-type', T, n, 'ENUM: adding values needs a schema migration (table rewrite on some engines).', 'For values that will grow, use a lookup table + FK; keep ENUM/CHECK only for fixed sets.');
        if (!sq && b === 'timestamp' && !/\bwith time zone/i.test(c.type))
          add('timestamp-type', T, n, 'TIMESTAMP: MySQL stops at 2038-01-19; PostgreSQL "timestamp" has no time zone.', 'MySQL: DATETIME storing UTC. PostgreSQL: TIMESTAMPTZ.', true);
        // unique per tenant, e.g. UNIQUE (organization_id, email), counts as unique
        if (/^(email|username|slug|sku)$/i.test(n) && ![t.pk, ...t.indexes.filter(i => i.unique).map(i => i.cols)].some(ix => ix.some(c => c.toLowerCase() === n.toLowerCase())))
          add('likely-unique', T, n, `${n} is usually unique but has no unique index: duplicates will creep in.`, `CREATE UNIQUE INDEX uq_${shortName(T)}_${n} ON ${T} (${n});`, true);
      }
      if (RESERVED.has(shortName(T).toLowerCase())) add('reserved-word', T, '', `Table name "${T}" is a reserved word: every query must quote it.`, 'Rename (e.g. users, orders, groups).');
    }
    if (camel && snake) add('mixed-naming', '(schema)', '', `Mixed naming: ${camel} camelCase and ${snake} snake_case columns.`, 'Pick one convention (snake_case is the SQL norm) and migrate.');
    return out.sort((a, b) => LEVELS[a.level] - LEVELS[b.level]);
  }

  // ---------- fixer: selected findings -> migration script + improved full schema ----------
  // The full schema is the original text with surgical edits, so comments, CHECKs and options survive.
  function improve(src, model, findings, ids, dialect = dialectOf(src || '')) {
    const my = dialect === 'mysql', sq = dialect === 'sqlite';
    const pick = new Set(ids), order = ['int-primary-key', ...Object.keys(RULES)]; // widen keys first: it also widens the columns that link to them
    const chosen = findings.filter(f => pick.has(f.id) && f.auto).sort((a, b) => order.indexOf(a.rule) - order.indexOf(b.rule));
    const T = n => model.tables.find(t => t.name === n);
    const qi = n => /^[a-z_][a-z0-9_$]*$/.test(n) && !RESERVED.has(n) ? n : my ? '`' + n + '`' : `"${n}"`;
    const qt = n => n.split('.').map(qi).join('.');
    const NUM = my ? 'DECIMAL(19,4)' : 'NUMERIC(19,4)', TS = my ? 'DATETIME(3)' : sq ? 'TEXT' : 'TIMESTAMPTZ', NOW = my ? 'CURRENT_TIMESTAMP(3)' : sq ? 'CURRENT_TIMESTAMP' : 'now()';
    const plain = type => ({ serial: 'INTEGER', bigserial: 'BIGINT', smallserial: 'SMALLINT' })[base(type)] || type;
    const retype = new Map(), adds = [], tail = [], steps = [];
    const key = (t, c) => `${t.name}|${c.name}`;
    const typeNow = (t, c) => retype.get(key(t, c))?.type ?? c.type;
    const alterType = (t, c, type, using) => my
      ? `ALTER TABLE ${qt(t.name)} MODIFY COLUMN ${qi(c.name)} ${type}${c.nullable ? '' : ' NOT NULL'}${c.auto ? ' AUTO_INCREMENT' : ''}${c.default ? ' DEFAULT ' + c.default : ''};`
      : `ALTER TABLE ${qt(t.name)} ALTER COLUMN ${qi(c.name)} TYPE ${type}${using ? ` USING ${using}` : ''};`;
    const setType = (sql, t, c, ddlType, migType = ddlType, using) => { retype.set(key(t, c), { t, c, type: ddlType }); sql.push(alterType(t, c, migType, using)); };
    const index = (sql, t, cols, unique) => {
      const s = `CREATE ${unique ? 'UNIQUE ' : ''}INDEX ${qi(`${unique ? 'uq' : 'idx'}_${shortName(t.name)}_${cols.join('_')}`.toLowerCase())} ON ${qt(t.name)} (${cols.map(qi).join(', ')});`;
      tail.push(s);
      sql.push(my || sq ? s : s.replace('INDEX', 'INDEX CONCURRENTLY') + ' -- outside a transaction; does not lock writes');
    };

    for (const f of chosen) {
      const t = T(f.table), c = f.column ? colOf(t, f.column.split(', ')[0]) : null, sql = [];
      if (!t) continue;
      switch (f.rule) {
        case 'int-primary-key': {
          const unsigned = /unsigned/i.test(c.type) ? ' UNSIGNED' : '', serial = /serial$/i.test(base(c.type));
          setType(sql, t, c, my ? 'BIGINT' + unsigned : serial ? 'BIGSERIAL' : 'BIGINT', 'BIGINT' + unsigned);
          if (!my && serial) sql.push(`ALTER SEQUENCE ${qi(`${shortName(t.name)}_${c.name}_seq`)} AS BIGINT; -- default sequence name; adjust if yours differs`);
          for (const ct of model.tables) for (const x of ct.fks) if (x.ref === t.name) x.cols.forEach((cn, i) => {
            const cc = colOf(ct, cn);
            if (cc && (x.refCols[i] || '').toLowerCase() === c.name.toLowerCase() && canon(typeNow(ct, cc)) !== canon('BIGINT' + unsigned))
              setType(sql, ct, cc, 'BIGINT' + unsigned);
          });
          break;
        }
        case 'fk-type-mismatch': {
          const x = t.fks.find(k => k.cols.some(n => n.toLowerCase() === c.name.toLowerCase()));
          const p = T(x.ref), pc = colOf(p, x.refCols[x.cols.findIndex(n => n.toLowerCase() === c.name.toLowerCase())]);
          if (canon(typeNow(t, c)) !== canon(typeNow(p, pc))) setType(sql, t, c, plain(typeNow(p, pc))); // already done by a widened key
          break;
        }
        case 'float-money': setType(sql, t, c, NUM); break;
        case 'date-as-string': {
          const ty = /(_date|^date|birthday|dob|_on)$/i.test(c.name) ? 'DATE' : TS;
          sql.push('-- every existing value must already be a valid date: check before running');
          setType(sql, t, c, ty, ty, my ? null : `NULLIF(trim(${qi(c.name)}), '')::${ty === 'DATE' ? 'date' : 'timestamptz'}`);
          break;
        }
        case 'timestamp-type': {
          const ty = my ? TS : TS + ((c.type.match(/\(\d\)/) || [''])[0]);
          setType(sql, t, c, ty, ty, my ? null : `${qi(c.name)} AT TIME ZONE 'UTC'`);
          break;
        }
        case 'fk-not-indexed': index(sql, t, f.column.split(', '), false); break;
        case 'uuid-as-text':
          sql.push('-- every existing value must already be a valid UUID: check before running');
          setType(sql, t, c, 'UUID', 'UUID', `${qi(c.name)}::uuid`);
          break;
        case 'myisam-engine': case 'utf8-not-utf8mb4': {
          const s = f.rule === 'myisam-engine' ? `ALTER TABLE ${qt(t.name)} ENGINE=InnoDB;` : `ALTER TABLE ${qt(t.name)} CONVERT TO CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;`;
          sql.push('-- rewrites the whole table: run it in a quiet window, or with an online schema change tool on big tables', s);
          tail.push(s);
          break;
        }
        case 'likely-unique':
          sql.push(`-- fails if duplicates exist: find them with SELECT ${qi(c.name)}, count(*) FROM ${qt(t.name)} GROUP BY 1 HAVING count(*) > 1;`);
          index(sql, t, [c.name], true);
          break;
        case 'no-primary-key': {
          const d = my ? 'id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY' : 'id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY';
          adds.push({ t, d, first: true });
          sql.push(`ALTER TABLE ${qt(t.name)} ADD COLUMN ${d}${my ? ' FIRST' : ''};`);
          break;
        }
        case 'no-audit-timestamps': {
          const defs = [`created_at ${TS} NOT NULL DEFAULT ${NOW}`];
          if (!colOf(t, 'updated_at')) defs.push(`updated_at ${TS} NOT NULL DEFAULT ${NOW}${my ? ' ON UPDATE CURRENT_TIMESTAMP(3)' : ''}`);
          defs.forEach(d => adds.push({ t, d }));
          if (sq) { // SQLite cannot add a NOT NULL column with a time default: add it empty, then fill it
            const cols = defs.map(d => d.split(' ')[0]);
            sql.push(...cols.map(n => `ALTER TABLE ${qt(t.name)} ADD COLUMN ${n} TEXT;`), `UPDATE ${qt(t.name)} SET ${cols.map(n => `${n} = CURRENT_TIMESTAMP`).join(', ')};`,
              '-- new rows: set these in the app, or rebuild the table with the definition in the improved schema');
          } else sql.push(...defs.map(d => `ALTER TABLE ${qt(t.name)} ADD COLUMN ${d};`));
          if (!my && defs[1]) sql.push(`-- ${sq ? 'SQLite' : 'PostgreSQL'} does not update updated_at by itself: set it in the app or a BEFORE UPDATE trigger`);
          break;
        }
      }
      if (sql.length) steps.push({ finding: f, sql });
    }

    let schema = null;
    if (src && !/^\s*[\[{]/.test(src)) {
      const edits = [];
      for (const { t, c, type } of retype.values()) {
        if (c.at) edits.push({ at: c.at[0], end: c.at[1], ins: type });
        else tail.unshift(alterType(t, c, type));
      }
      for (const a of adds) {
        if (a.t.open == null) tail.unshift(`ALTER TABLE ${qt(a.t.name)} ADD COLUMN ${a.d};`);
        else edits.push(a.first ? { at: a.t.open, end: a.t.open, ins: `\n  ${a.d},` } : { at: a.t.end, end: a.t.end, ins: `,\n  ${a.d}` });
      }
      // apply back to front; equal offsets in reverse so inserted lines keep their order
      schema = edits.map((e, i) => ({ ...e, i })).sort((a, b) => b.at - a.at || b.i - a.i)
        .reduce((s, e) => s.slice(0, e.at) + e.ins + s.slice(e.end), src);
      if (tail.length) schema = schema.replace(/\s*$/, '') + `\n\n-- Added by Eskima\n${tail.join('\n')}\n`;
    }

    const name = my ? 'MySQL' : sq ? 'SQLite' : 'PostgreSQL';
    const migration = [
      `-- Eskima migration for ${name}: ${steps.length} fix${steps.length === 1 ? '' : 'es'}`,
      '-- Review every statement. Run it on a copy or a staging database first, and back up production.',
      '-- Type changes rewrite the table: on large tables use expand -> migrate -> contract (standards section 10).',
      ...(my && chosen.some(f => f.rule === 'timestamp-type' || f.rule === 'date-as-string')
        ? ['', "SET time_zone = '+00:00'; -- TIMESTAMP values are read in the session time zone: UTC keeps them unchanged as DATETIME"] : []),
      '',
      ...steps.map(({ finding: f, sql }) => `-- [${f.level}] ${f.table}${f.column ? '.' + f.column : ''}: ${RULES[f.rule].title}\n${sql.join('\n')}\n`),
    ].join('\n');
    const after = schema ? audit(parse(schema), dialect) : null;
    return { dialect, migration, schema, steps, after };
  }

  // ---------- order: tables parents-first, for seeding data and creating tables ----------
  // Kahn's algorithm over foreign keys; self-links are fine (insert the parent row first). When only cycles
  // are left, the first table that really is in a cycle has its links deferred (load them empty, fill in
  // later), and ordering carries on, so tables that merely depend on a cycle still get a proper place.
  function order({ tables }) {
    const deps = new Map(tables.map(t => [t.name, new Set(t.fks.filter(f => !f.missing && f.ref !== t.name).map(f => f.ref))]));
    const out = [], done = new Set(), cycles = [];
    const reaches = (from, to, seen = new Set()) => [...deps.get(from)].some(d => !done.has(d) && (d === to || (!seen.has(d) && (seen.add(d), reaches(d, to, seen)))));
    while (out.length < tables.length) {
      const next = tables.find(t => !done.has(t.name) && [...deps.get(t.name)].every(d => done.has(d)));
      if (next) { out.push(next.name); done.add(next.name); continue; }
      const t = tables.find(t => !done.has(t.name) && reaches(t.name, t.name));
      for (const f of t.fks) if (!done.has(f.ref) && f.ref !== t.name) cycles.push({ table: t.name, cols: f.cols, ref: f.ref });
      out.push(t.name); done.add(t.name);
    }
    return { order: out, cycles };
  }

  // ---------- mermaid: an ER diagram GitHub, GitLab and most docs tools render ----------
  function mermaid({ tables }) {
    const id = n => n.replace(/[^\w-]/g, '_'), word = t => (base(t) || 'text').replace(/[^\w]/g, '_');
    const lines = ['erDiagram'];
    for (const t of tables) {
      const fk = new Set(t.fks.flatMap(f => f.cols.map(c => c.toLowerCase())));
      const uq = new Set(t.indexes.filter(i => i.unique && i.cols.length === 1).map(i => i.cols[0].toLowerCase()));
      lines.push(`  ${id(t.name)} {`);
      for (const c of t.columns) {
        const k = [c.pk && 'PK', fk.has(c.name.toLowerCase()) && 'FK', !c.pk && uq.has(c.name.toLowerCase()) && 'UK'].filter(Boolean).join(', ');
        lines.push(`    ${word(c.type)} ${id(c.name)}${k ? ' ' + k : ''}${c.nullable && !c.pk ? ' "optional"' : ''}`);
      }
      lines.push('  }');
    }
    for (const t of tables) for (const f of t.fks) if (!f.missing) {
      const optional = f.cols.some(n => colOf(t, n)?.nullable);
      lines.push(`  ${id(f.ref)} ${optional ? '|o' : '||'}--o{ ${id(t.name)} : "${f.cols.join(', ')}"`);
    }
    return lines.join('\n');
  }

  const api = { parse, audit, improve, dialectOf, order, mermaid, RULES };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else globalThis.Eskima = api;

  if (typeof require !== 'undefined' && typeof module !== 'undefined' && require.main === module) {
    const fs = require('fs'), path = require('path');
    const args = process.argv.slice(2), file = args.find(a => !a.startsWith('--'));
    const opt = k => { const a = args.find(x => x === '--' + k || x.startsWith(`--${k}=`)); return a == null ? null : a.includes('=') ? a.split('=')[1] : true; };
    if (!file) {
      console.error(`usage: node eskima.js <schema.sql|schema.json> [--json]
       node eskima.js <schema.sql> --fix[=all|rule,rule|id,id] [--dialect=postgres|mysql] [--out=dir]
  --fix writes <name>.migration.sql and <name>.improved.sql with the selected automatic fixes.
       node eskima.js <schema.sql> --order     tables parents-first (seed and create order), and links to defer in cycles
       node eskima.js <schema.sql> --mermaid   ER diagram in Mermaid, for README files and docs`);
      process.exit(2);
    }
    const text = fs.readFileSync(file, 'utf8'), model = parse(text), findings = audit(model, opt('dialect') || dialectOf(text));
    const n = (fs_, l) => fs_.filter(f => f.level === l).length;
    if (opt('mermaid')) { console.log(mermaid(model)); process.exit(0); }
    if (opt('order')) {
      const o = order(model);
      o.order.forEach((t, i) => console.log(`${String(i + 1).padStart(3)}. ${t}`));
      if (o.cycles.length) console.log(`\nThese links form a cycle: insert the rows with them empty, then fill them in, or add the foreign key after loading:\n${o.cycles.map(c => `  ${c.table}.${c.cols.join(', ')} -> ${c.ref}`).join('\n')}`);
      process.exit(0);
    }
    const fix = opt('fix');
    if (fix) {
      const want = fix === true || fix === 'all' ? null : new Set(String(fix).split(','));
      const ids = findings.filter(f => f.auto && (!want || want.has(f.rule) || want.has(f.id))).map(f => f.id);
      const r = improve(text, model, findings, ids, opt('dialect') || dialectOf(text));
      const out = opt('out') || path.dirname(file), stem = path.basename(file).replace(/\.[^.]+$/, '');
      fs.mkdirSync(out, { recursive: true });
      const mig = path.join(out, `${stem}.migration.sql`);
      fs.writeFileSync(mig, r.migration);
      console.log(`Applied ${r.steps.length} automatic fix(es) for ${r.dialect}.`);
      console.log(`  migration: ${mig}`);
      if (r.schema) {
        const imp = path.join(out, `${stem}.improved.sql`);
        fs.writeFileSync(imp, r.schema);
        console.log(`  improved:  ${imp}`);
        for (const l of ['critical', 'warning', 'info']) console.log(`  ${l}: ${n(findings, l)} -> ${n(r.after, l)}`);
      }
      process.exit(r.after && r.after.some(f => f.level === 'critical') ? 1 : 0);
    }
    if (opt('json')) console.log(JSON.stringify({ ...model, findings }, null, 2));
    else {
      console.log(`${model.tables.length} tables · ${n(findings, 'critical')} critical · ${n(findings, 'warning')} warning · ${n(findings, 'info')} info\n`);
      for (const f of findings) console.log(`[${f.level.toUpperCase()}] ${f.table}${f.column ? '.' + f.column : ''} (${f.rule})${f.auto ? ' [auto-fix]' : ''}\n  ${f.msg}${f.fix ? '\n  fix: ' + f.fix : ''}\n`);
    }
    process.exit(findings.some(f => f.level === 'critical') ? 1 : 0);
  }
})();
