// Eskima: SQL DDL / JSON schema parser + auditor.
// Browser: <script src="eskima.js"> exposes window.Eskima.
// Node:    node eskima.js schema.sql [--json]   (exit 1 when critical findings exist)
(function () {
  // ponytail: names may be quoted but not contain spaces; enough for real-world DDL dumps.
  const N = '([\\w$.`"\\[\\]]+)';
  const unq = s => s.replace(/[`"\[\]]/g, '');
  const list = s => s.split(',').map(c => unq(c.trim().split(/[\s(]/)[0])).filter(Boolean);

  // Split on `sep` at paren depth 0, ignoring quoted text and $$ bodies.
  function splitTop(s, sep) {
    const out = [];
    let depth = 0, q = null, start = 0;
    for (let i = 0; i < s.length; i++) {
      const c = s[i];
      if (q) { if (s.startsWith(q, i)) { i += q.length - 1; q = null; } continue; }
      if (s.startsWith('$$', i)) { q = '$$'; i++; continue; }
      if (c === "'" || c === '"' || c === '`') q = c;
      else if (c === '(') depth++;
      else if (c === ')') depth--;
      else if (c === sep && depth === 0) { out.push(s.slice(start, i)); start = i + 1; }
    }
    out.push(s.slice(start));
    return out.map(x => x.trim()).filter(Boolean);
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

  function column(t, d) {
    const m = d.match(/^(`[^`]+`|"[^"]+"|\[[^\]]+\]|[\w$]+)\s+([\s\S]*)$/);
    if (!m) return;
    const rest = m[2];
    const type = (rest.match(/^\w+(?:\s+(?:varying|precision|unsigned|zerofill))*\s*(?:\([^)]*\))?(?:\s+(?:unsigned|zerofill|with(?:out)?\s+time\s+zone))*(?:\s*\[\])?/i) || [''])[0].replace(/\s+/g, ' ').trim();
    const col = {
      name: unq(m[1]),
      type,
      nullable: !/\bnot\s+null\b|\bprimary\s+key\b/i.test(rest),
      unique: /\bunique\b/i.test(rest),
      auto: /auto_increment|\bidentity\b|^(?:big|small)?serial\b/i.test(rest),
      default: (rest.match(/\bdefault\s+('(?:[^']|'')*'|\([^)]*\)|[^\s,]+)/i) || [])[1] || '',
    };
    t.columns.push(col);
    if (/\bprimary\s+key\b/i.test(rest)) t.pk.push(col.name);
    if (col.unique) t.indexes.push({ cols: [col.name], unique: true });
    const r = rest.match(new RegExp(`\\breferences\\s+${N}\\s*(?:\\(([^)]*)\\))?`, 'i'));
    if (r) t.fks.push(fk([col.name], r[1], r[2], rest));
  }

  function def(t, d) {
    let m;
    d = d.replace(/^constraint\s+\S+\s+/i, '');
    if ((m = d.match(/^primary\s+key\s*\(([^)]*)\)/i))) t.pk.push(...list(m[1]));
    else if ((m = d.match(new RegExp(`^foreign\\s+key\\s*(?:${N}\\s*)?\\(([^)]*)\\)\\s*references\\s+${N}\\s*(?:\\(([^)]*)\\))?`, 'i'))))
      t.fks.push(fk(list(m[2]), m[3], m[4], d));
    else if ((m = d.match(/^unique\b\s*(?:key|index)?\s*(?:[\w$`"]+\s*)?\(([^)]*)\)/i))) t.indexes.push({ cols: list(m[1]), unique: true });
    else if ((m = d.match(/^(?:fulltext\s+|spatial\s+)?(?:key|index)\b\s*(?:[\w$`"]+\s*)?(?:using\s+\w+\s*)?\(([^)]*)\)/i))) t.indexes.push({ cols: list(m[1]), unique: false });
    else if (/^(check|exclude|period|like)\b/i.test(d)) return;
    else column(t, d);
  }

  function parse(text) {
    const src = text.trim();
    if (src.startsWith('{') || src.startsWith('[')) {
      const j = JSON.parse(src);
      return finish(Array.isArray(j) ? j : j.tables || []);
    }
    const sql = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/--[^\n]*/g, '');
    const tables = {};
    const get = n => (tables[unq(n)] ||= { name: unq(n), columns: [], pk: [], fks: [], indexes: [] });
    for (const st of splitTop(sql, ';')) {
      let m;
      if ((m = st.match(new RegExp(`^create\\s+(?:or\\s+replace\\s+)?(?:(?:global|local)\\s+)?(?:temp(?:orary)?\\s+|unlogged\\s+)?table\\s+(?:if\\s+not\\s+exists\\s+)?${N}\\s*\\(`, 'i')))) {
        const t = get(m[1]), start = m[0].length;
        splitTop(st.slice(start, closeParen(st, start)), ',').forEach(d => def(t, d));
      } else if ((m = st.match(new RegExp(`^create\\s+(unique\\s+)?index\\s+(?:concurrently\\s+)?(?:if\\s+not\\s+exists\\s+)?(?:${N}\\s+)?on\\s+(?:only\\s+)?${N}\\s*(?:using\\s+\\w+\\s*)?\\(`, 'i')))) {
        const start = m[0].length;
        get(m[3]).indexes.push({ cols: list(st.slice(start, closeParen(st, start))), unique: !!m[1] });
      } else if ((m = st.match(new RegExp(`^alter\\s+table\\s+(?:only\\s+)?(?:if\\s+exists\\s+)?${N}\\s+`, 'i')))) {
        const t = get(m[1]);
        splitTop(st.slice(m[0].length), ',').forEach(a => {
          const d = a.replace(/^add\s+(?:column\s+)?(?:if\s+not\s+exists\s+)?/i, '');
          if (d !== a) def(t, d); // ponytail: only ADD is tracked; DROP/ALTER/RENAME are ignored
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

  // ---------- audit ----------
  const RESERVED = new Set('user order group key table select where from index check column default references desc limit range rank role position values comment'.split(' '));
  const LEVELS = { critical: 0, warning: 1, info: 2 };
  const base = type => type.toLowerCase().split(/[\s(\[]/)[0];
  const canon = type => {
    const b = { serial: 'integer', int: 'integer', int4: 'integer', bigserial: 'bigint', int8: 'bigint', smallserial: 'smallint', int2: 'smallint' }[base(type)] || base(type);
    return b + (/unsigned/i.test(type) ? ' unsigned' : '');
  };

  function audit({ tables }) {
    const out = [];
    const add = (level, rule, table, column, msg, fix = '') => out.push({ level, rule, table, column, msg, fix });
    const byName = new Map(tables.map(t => [t.name, t]));
    const colOf = (t, n) => t.columns.find(c => c.name.toLowerCase() === String(n).toLowerCase());
    const leads = (t, cols) => [t.pk, ...t.indexes.map(i => i.cols)].some(ix => cols.every((c, i) => (ix[i] || '').toLowerCase() === c.toLowerCase()));
    let camel = 0, snake = 0;

    for (const t of tables) {
      const T = t.name;
      if (!t.pk.length) add('critical', 'no-primary-key', T, '', 'Table has no primary key: rows cannot be addressed reliably, replication/ORMs/updates break.', `Add a surrogate key, e.g. id BIGINT PRIMARY KEY (auto-increment/identity) or a UUIDv7.`);
      if (t.pk.length === 1) {
        const c = colOf(t, t.pk[0]);
        if (c && c.auto && /^(int|integer|int4|serial|mediumint|smallint|tinyint|smallserial)$/.test(base(c.type)))
          add('warning', 'int-primary-key', T, c.name, `Auto-increment ${c.type} key overflows at ~2.1B (signed int) or less; big systems hit this.`, `Use BIGINT (or BIGSERIAL / GENERATED ... AS IDENTITY on bigint).`);
      }
      if (t.columns.length > 50) add('warning', 'wide-table', T, '', `${t.columns.length} columns: wide tables are slow to scan and hard to migrate.`, 'Split rarely-used or 1:1 optional groups into side tables.');
      if (t.columns.length && !t.columns.some(c => /^(created|inserted)_?(at|on|date|time)$/i.test(c.name)))
        add('info', 'no-audit-timestamps', T, '', 'No created_at / updated_at columns: no way to debug, sync, or backfill by time.', 'Add created_at and updated_at (timestamp, UTC, NOT NULL DEFAULT now).');

      const seen = new Map();
      for (const ix of [t.pk, ...t.indexes.map(i => i.cols)].filter(x => x.length)) {
        const k = ix.join(',').toLowerCase();
        if (seen.has(k)) add('info', 'duplicate-index', T, k, `Index on (${k}) is defined more than once: wasted writes and storage.`, 'Drop the duplicate.');
        seen.set(k, 1);
      }

      for (const f of t.fks) {
        const cols = f.cols.join(', ');
        if (f.missing) { add('critical', 'fk-missing-table', T, cols, `Foreign key references "${f.ref}", which is not in the schema.`, `Create ${f.ref} or fix the reference.`); continue; }
        const r = byName.get(f.ref);
        f.cols.forEach((cn, i) => {
          const c = colOf(t, cn), rc = colOf(r, f.refCols[i] || '');
          if (!c) add('critical', 'fk-missing-column', T, cn, `Foreign key column ${cn} does not exist.`);
          if (!rc) add('critical', 'fk-missing-column', T, cn, `Referenced column ${f.ref}.${f.refCols[i] || '?'} does not exist.`);
          else if (c && canon(c.type) !== canon(rc.type))
            add('critical', 'fk-type-mismatch', T, cn, `${cn} is ${c.type} but ${f.ref}.${rc.name} is ${rc.type}: FK creation fails on MySQL and joins skip indexes.`, `Make ${cn} the same type as ${f.ref}.${rc.name} (${rc.type}).`);
        });
        if (!leads(t, f.cols))
          add('warning', 'fk-not-indexed', T, cols, `Foreign key (${cols}) has no index: joins and ON DELETE checks on ${f.ref} do full scans (PostgreSQL does not auto-index FKs).`, `CREATE INDEX idx_${T.split('.').pop()}_${f.cols.join('_')} ON ${T} (${cols});`);
        if (!f.onDelete) add('info', 'fk-no-on-delete', T, cols, `No ON DELETE rule for → ${f.ref}: decide explicitly (RESTRICT, CASCADE, SET NULL).`);
      }

      const fkCols = new Set(t.fks.flatMap(f => f.cols.map(c => c.toLowerCase())));
      for (const c of t.columns) {
        const n = c.name, b = base(c.type);
        if (/[a-z][A-Z]/.test(n)) camel++; else if (n.includes('_')) snake++;
        if (/(price|amount|total|cost|balance|salary|fee|tax|payment|revenue|money)/i.test(n) && /^(float|double|real|float4|float8)$/.test(b))
          add('critical', 'float-money', T, n, `Money stored as ${c.type}: binary floats round (0.1 + 0.2 ≠ 0.3), totals drift.`, `Use DECIMAL(19,4) / NUMERIC, or integer minor units (cents).`);
        if (/(_at|_on|_date|_time|^date|birthday|dob)$/i.test(n) && /^(char|varchar|text|nvarchar|string|character)$/.test(b))
          add('critical', 'date-as-string', T, n, `Date/time stored as ${c.type}: no validation, wrong sorting, no date math, no index range scans.`, 'Use DATE / TIMESTAMP (store UTC).');
        if (/_id$/i.test(n) && !c.pk && !fkCols.has(n.toLowerCase()))
          add('warning', 'implicit-relation', T, n, `${n} looks like a reference but has no FOREIGN KEY: orphans and dangling ids will accumulate.`, 'Add a FOREIGN KEY constraint (or document it as an external/system id).');
        if (/(_ids|_list|_csv)$/i.test(n) && /^(char|varchar|text|nvarchar|json|jsonb|string)$/.test(b))
          add('warning', 'multi-value-column', T, n, `${n} stores a list in one column (breaks 1NF): no FK integrity, no index, painful queries.`, 'Use a junction table (parent_id, child_id) with a composite primary key.');
        if (RESERVED.has(n.toLowerCase())) add('warning', 'reserved-word', T, n, `Column name "${n}" is a reserved word: every query must quote it.`, 'Rename (e.g. sort_order, user_id, group_name).');
        if (b === 'enum') add('info', 'enum-type', T, n, 'ENUM: adding values needs a schema migration (table rewrite on some engines).', 'For values that will grow, use a lookup table + FK; keep ENUM/CHECK only for fixed sets.');
        if (b === 'timestamp' && !/\bwith time zone/i.test(c.type))
          add('info', 'timestamp-type', T, n, 'TIMESTAMP: MySQL stops at 2038-01-19; PostgreSQL "timestamp" has no time zone.', 'MySQL: DATETIME storing UTC. PostgreSQL: TIMESTAMPTZ.');
        if (/^(email|username|slug|sku)$/i.test(n) && !leads(t, [n]))
          add('info', 'likely-unique', T, n, `${n} is usually unique but has no unique index: duplicates will creep in.`, `CREATE UNIQUE INDEX uq_${T.split('.').pop()}_${n} ON ${T} (${n});`);
      }
      if (RESERVED.has(T.split('.').pop().toLowerCase())) add('warning', 'reserved-word', T, '', `Table name "${T}" is a reserved word: every query must quote it.`, 'Rename (e.g. users, orders, groups).');
    }
    if (camel && snake) add('info', 'mixed-naming', '(schema)', '', `Mixed naming: ${camel} camelCase and ${snake} snake_case columns.`, 'Pick one convention (snake_case is the SQL norm) and migrate.');
    return out.sort((a, b) => LEVELS[a.level] - LEVELS[b.level]);
  }

  const api = { parse, audit };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else globalThis.Eskima = api;

  if (typeof require !== 'undefined' && typeof module !== 'undefined' && require.main === module) {
    const [file, flag] = process.argv.slice(2);
    if (!file) { console.error('usage: node eskima.js <schema.sql|schema.json> [--json]'); process.exit(2); }
    const model = parse(require('fs').readFileSync(file, 'utf8'));
    const findings = audit(model);
    if (flag === '--json') console.log(JSON.stringify({ ...model, findings }, null, 2));
    else {
      const n = l => findings.filter(f => f.level === l).length;
      console.log(`${model.tables.length} tables · ${n('critical')} critical · ${n('warning')} warning · ${n('info')} info\n`);
      for (const f of findings) console.log(`[${f.level.toUpperCase()}] ${f.table}${f.column ? '.' + f.column : ''} (${f.rule})\n  ${f.msg}${f.fix ? '\n  fix: ' + f.fix : ''}\n`);
    }
    process.exit(findings.some(f => f.level === 'critical') ? 1 : 0);
  }
})();
