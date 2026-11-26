import fs from 'fs';
import { getTableColumns, getTableName, type SQL } from 'drizzle-orm';
import * as schema from './schema.ts';

const MOCK_DB_FILE = '/tmp/cineverse-mock-db.json';

type Row = Record<string, unknown>;

interface TableMeta {
  name: string;
  columns: Record<string, { name: string; default?: unknown; primary?: boolean }>;
  sqlColToJsProp: Record<string, string>;
  hasSerialId: boolean;
  uniqueSets: string[][];
}

const TABLES: Record<string, unknown> = {
  users: schema.users,
  app_settings: schema.appSettings,
  movies: schema.movies,
  theatres: schema.theatres,
  screens: schema.screens,
  seats: schema.seats,
  shows: schema.shows,
  bookings: schema.bookings,
  booking_seats: schema.bookingSeats,
  payments: schema.payments,
};

const UNIQUE_CONSTRAINTS: Record<string, string[][]> = {
  users: [['id'], ['uid']],
  app_settings: [['key']],
  movies: [['id'], ['slug']],
  theatres: [['id']],
  screens: [['id']],
  seats: [['id'], ['screenId', 'seatCode']],
  shows: [['id']],
  bookings: [['id'], ['bookingCode']],
  booking_seats: [['id'], ['showId', 'seatId']],
  payments: [['id']],
};

const SERIAL_TABLES = new Set([
  'users',
  'movies',
  'theatres',
  'screens',
  'seats',
  'shows',
  'bookings',
  'booking_seats',
  'payments',
]);

function getMeta(table: unknown): TableMeta {
  const name = getTableName(table as Parameters<typeof getTableName>[0]);
  const cols = getTableColumns(table as Parameters<typeof getTableColumns>[0]) as Record<
    string,
    { name: string; default?: unknown; primary?: boolean }
  >;
  const sqlColToJsProp: Record<string, string> = {};
  for (const [jsProp, col] of Object.entries(cols)) {
    sqlColToJsProp[col.name] = jsProp;
  }
  return {
    name,
    columns: cols,
    sqlColToJsProp,
    hasSerialId: SERIAL_TABLES.has(name),
    uniqueSets: UNIQUE_CONSTRAINTS[name] || [['id']],
  };
}

interface StoreState {
  tables: Record<string, Row[]>;
  sequences: Record<string, number>;
}

function createInitialState(): StoreState {
  const tables: Record<string, Row[]> = {};
  const sequences: Record<string, number> = {};
  for (const tableName of Object.keys(TABLES)) {
    tables[tableName] = [];
    sequences[tableName] = 1;
  }
  return { tables, sequences };
}

function cloneState(state: StoreState): StoreState {
  const tables: Record<string, Row[]> = {};
  for (const [k, rows] of Object.entries(state.tables)) {
    tables[k] = rows.map((r) => ({ ...r }));
  }
  return {
    tables,
    sequences: { ...state.sequences },
  };
}

// Evaluate Drizzle SQL expressions against a row
function flattenTokens(node: unknown, out: unknown[] = []): unknown[] {
  if (node === null || node === undefined) return out;
  if (Array.isArray(node)) {
    // Keep parameter arrays intact when preceded by ' in '
    out.push(node);
    return out;
  }
  if (typeof node === 'object') {
    const obj = node as Record<string, unknown>;
    if ('queryChunks' in obj && Array.isArray(obj.queryChunks)) {
      for (const chunk of obj.queryChunks) {
        flattenTokens(chunk, out);
      }
      return out;
    }
    if ('value' in obj && Array.isArray(obj.value) && Object.keys(obj).length <= 2) {
      // StringChunk
      for (const s of obj.value) {
        if (typeof s === 'string' && s.length > 0) {
          out.push({ __sqlText: s });
        }
      }
      return out;
    }
  }
  out.push(node);
  return out;
}

function isColumnLike(x: unknown): x is { name: string } {
  return (
    typeof x === 'object' &&
    x !== null &&
    'name' in x &&
    typeof (x as { name: unknown }).name === 'string' &&
    !('__sqlText' in x) &&
    !('encoder' in x)
  );
}

function extractValue(x: unknown): unknown {
  if (typeof x === 'object' && x !== null && 'value' in x && 'encoder' in x) {
    return (x as { value: unknown }).value;
  }
  return x;
}

function evaluateCondition(sqlExpr: SQL | undefined, row: Row, meta: TableMeta): boolean {
  if (!sqlExpr) return true;

  // Check if this SQL node is an `and(...)` or top-level wrapper
  const rawChunks = (sqlExpr as unknown as { queryChunks?: unknown[] }).queryChunks;
  if (!rawChunks) return true;

  // Inspect top-level chunks: `and(...)` wraps inner SQL nodes separated by ` and `
  const tokens = flattenTokens(sqlExpr);
  return evalTokenSlice(tokens, row, meta);
}

function evalTokenSlice(tokens: unknown[], row: Row, meta: TableMeta): boolean {
  // Strip outer matching parentheses if present
  let start = 0;
  let end = tokens.length;
  while (
    end - start >= 2 &&
    isText(tokens[start], '(') &&
    isText(tokens[end - 1], ')') &&
    findMatchingParen(tokens, start) === end - 1
  ) {
    start += 1;
    end -= 1;
  }

  // Split by top-level ' and '
  let depth = 0;
  const andParts: unknown[][] = [];
  let current: unknown[] = [];
  for (let i = start; i < end; i++) {
    const t = tokens[i];
    if (isText(t, '(')) depth++;
    else if (isText(t, ')')) depth--;
    else if (depth === 0 && isText(t, ' and ')) {
      andParts.push(current);
      current = [];
      continue;
    }
    current.push(t);
  }
  andParts.push(current);

  if (andParts.length > 1) {
    return andParts.every((part) => evalTokenSlice(part, row, meta));
  }

  const slice = andParts[0];
  // Handle: lower(col) = val
  if (
    slice.length >= 4 &&
    isText(slice[0], 'lower(') &&
    isColumnLike(slice[1]) &&
    isText(slice[2], ') = ')
  ) {
    const prop = meta.sqlColToJsProp[slice[1].name] || slice[1].name;
    const expected = String(extractValue(slice[3]) ?? '').toLowerCase();
    return String(row[prop] ?? '').toLowerCase() === expected;
  }

  // Handle: col = val
  if (slice.length === 3 && isColumnLike(slice[0]) && isText(slice[1], ' = ')) {
    const prop = meta.sqlColToJsProp[slice[0].name] || slice[0].name;
    const expected = extractValue(slice[2]);
    return row[prop] === expected;
  }

  // Handle: col in [vals]
  if (slice.length === 3 && isColumnLike(slice[0]) && isText(slice[1], ' in ')) {
    const prop = meta.sqlColToJsProp[slice[0].name] || slice[0].name;
    const listRaw = slice[2];
    const list = Array.isArray(listRaw) ? listRaw.map(extractValue) : [extractValue(listRaw)];
    return list.includes(row[prop]);
  }

  return true;
}

function isText(t: unknown, expected: string): boolean {
  return (
    typeof t === 'object' &&
    t !== null &&
    '__sqlText' in t &&
    (t as { __sqlText: string }).__sqlText === expected
  );
}

function findMatchingParen(tokens: unknown[], openIdx: number): number {
  let depth = 0;
  for (let i = openIdx; i < tokens.length; i++) {
    if (isText(tokens[i], '(')) depth++;
    else if (isText(tokens[i], ')')) {
      depth--;
      if (depth === 0) return i;
    }
  }
  return -1;
}

function parseOrderSpecs(
  orderExprs: SQL[],
  meta: TableMeta
): Array<{ prop: string; dir: 'asc' | 'desc' }> {
  const specs: Array<{ prop: string; dir: 'asc' | 'desc' }> = [];
  for (const expr of orderExprs) {
    const tokens = flattenTokens(expr);
    let colName = '';
    let dir: 'asc' | 'desc' = 'asc';
    for (const t of tokens) {
      if (isColumnLike(t)) colName = t.name;
      if (isText(t, ' desc')) dir = 'desc';
      if (isText(t, ' asc')) dir = 'asc';
    }
    if (colName) {
      specs.push({ prop: meta.sqlColToJsProp[colName] || colName, dir });
    }
  }
  return specs;
}

function compareValues(a: unknown, b: unknown): number {
  if (a === b) return 0;
  if (a === null || a === undefined) return -1;
  if (b === null || b === undefined) return 1;
  if (a instanceof Date && b instanceof Date) return a.getTime() - b.getTime();
  if (typeof a === 'number' && typeof b === 'number') return a - b;
  return String(a).localeCompare(String(b));
}

function projectFields(row: Row, fields?: Record<string, unknown>): Row {
  if (!fields) return { ...row };
  const out: Row = {};
  for (const [alias, colOrExpr] of Object.entries(fields)) {
    if (isColumnLike(colOrExpr)) {
      const prop = colOrExpr.name;
      const matchKey = Object.keys(row).find(
        (k) => k === prop || k.replace(/[A-Z]/g, (m) => `_${m.toLowerCase()}`) === prop
      );
      out[alias] = matchKey ? row[matchKey] : undefined;
    } else {
      out[alias] = row[alias];
    }
  }
  return out;
}

function isCountQuery(fields?: Record<string, unknown>): string | null {
  if (!fields) return null;
  for (const [alias, expr] of Object.entries(fields)) {
    const tokens = flattenTokens(expr);
    if (tokens.some((t) => isText(t, 'count('))) {
      return alias;
    }
  }
  return null;
}

function applyDefaults(row: Row, meta: TableMeta, state: StoreState): Row {
  const next: Row = { ...row };
  if (meta.hasSerialId && next.id === undefined) {
    next.id = state.sequences[meta.name]++;
  }
  for (const [jsProp, col] of Object.entries(meta.columns)) {
    if (next[jsProp] === undefined) {
      if (jsProp === 'createdAt' || jsProp === 'updatedAt') {
        next[jsProp] = new Date();
      } else if (col.default !== undefined && typeof col.default !== 'object') {
        next[jsProp] = col.default;
      } else if (jsProp === 'passwordHash' || jsProp === 'bookingId') {
        next[jsProp] = null;
      }
    }
  }
  return next;
}

function getConflictTargetProps(target: unknown, meta: TableMeta): string[] | null {
  if (!target) return null;
  const arr = Array.isArray(target) ? target : [target];
  return arr.map((col) => {
    if (isColumnLike(col)) {
      return meta.sqlColToJsProp[col.name] || col.name;
    }
    return String(col);
  });
}

function findConflictingRow(
  existingRows: Row[],
  candidate: Row,
  uniqueSets: string[][]
): Row | undefined {
  for (const keySet of uniqueSets) {
    const allDefined = keySet.every((k) => candidate[k] !== undefined && candidate[k] !== null);
    if (!allDefined) continue;
    const found = existingRows.find((r) => keySet.every((k) => r[k] === candidate[k]));
    if (found) return found;
  }
  return undefined;
}

function cascadeDelete(state: StoreState, tableName: string, deletedRows: Row[]) {
  if (deletedRows.length === 0) return;
  const ids = new Set(deletedRows.map((r) => r.id));

  if (tableName === 'movies') {
    const delShows = state.tables.shows.filter((s) => ids.has(s.movieId));
    state.tables.shows = state.tables.shows.filter((s) => !ids.has(s.movieId));
    cascadeDelete(state, 'shows', delShows);
  } else if (tableName === 'theatres') {
    const delScreens = state.tables.screens.filter((s) => ids.has(s.theatreId));
    state.tables.screens = state.tables.screens.filter((s) => !ids.has(s.theatreId));
    cascadeDelete(state, 'screens', delScreens);

    const delShows = state.tables.shows.filter((s) => ids.has(s.theatreId));
    state.tables.shows = state.tables.shows.filter((s) => !ids.has(s.theatreId));
    cascadeDelete(state, 'shows', delShows);
  } else if (tableName === 'screens') {
    state.tables.seats = state.tables.seats.filter((s) => !ids.has(s.screenId));
    const delShows = state.tables.shows.filter((s) => ids.has(s.screenId));
    state.tables.shows = state.tables.shows.filter((s) => !ids.has(s.screenId));
    cascadeDelete(state, 'shows', delShows);
  } else if (tableName === 'shows') {
    const delBookings = state.tables.bookings.filter((b) => ids.has(b.showId));
    state.tables.bookings = state.tables.bookings.filter((b) => !ids.has(b.showId));
    cascadeDelete(state, 'bookings', delBookings);
    state.tables.booking_seats = state.tables.booking_seats.filter((bs) => !ids.has(bs.showId));
  } else if (tableName === 'bookings') {
    state.tables.booking_seats = state.tables.booking_seats.filter((bs) => !ids.has(bs.bookingId));
    state.tables.payments = state.tables.payments.filter((p) => !ids.has(p.bookingId));
  } else if (tableName === 'users') {
    const delBookings = state.tables.bookings.filter((b) => ids.has(b.userId));
    state.tables.bookings = state.tables.bookings.filter((b) => !ids.has(b.userId));
    cascadeDelete(state, 'bookings', delBookings);
    state.tables.payments = state.tables.payments.filter((p) => !ids.has(p.userId));
  }
}

function buildExecutor(getState: () => StoreState, setState: (s: StoreState) => void) {
  const baseExecutor = {
    select(fields?: Record<string, unknown>) {
      let targetTable: unknown;
      let whereExpr: SQL | undefined;
      let orderExprs: SQL[] = [];
      let limitNum: number | undefined;

      const execute = (): Row[] => {
        const state = getState();
        const meta = getMeta(targetTable);
        let rows = (state.tables[meta.name] || []).filter((r) =>
          evaluateCondition(whereExpr, r, meta)
        );

        const countAlias = isCountQuery(fields);
        if (countAlias) {
          return [{ [countAlias]: rows.length }];
        }

        if (orderExprs.length > 0) {
          const specs = parseOrderSpecs(orderExprs, meta);
          rows = [...rows].sort((a, b) => {
            for (const spec of specs) {
              const cmp = compareValues(a[spec.prop], b[spec.prop]);
              if (cmp !== 0) return spec.dir === 'desc' ? -cmp : cmp;
            }
            return 0;
          });
        }

        if (limitNum !== undefined) {
          rows = rows.slice(0, limitNum);
        }

        return rows.map((r) => projectFields(r, fields));
      };

      const chain = {
        from(table: unknown) {
          targetTable = table;
          return chain;
        },
        where(cond: SQL) {
          whereExpr = cond;
          return chain;
        },
        orderBy(...exprs: SQL[]) {
          orderExprs = exprs;
          return chain;
        },
        limit(n: number) {
          limitNum = n;
          return chain;
        },
        then<TResult1 = Row[], TResult2 = never>(
          onfulfilled?: ((value: Row[]) => TResult1 | PromiseLike<TResult1>) | null,
          onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null
        ) {
          return Promise.resolve().then(execute).then(onfulfilled, onrejected);
        },
      };
      return chain;
    },

    insert(table: unknown) {
      const meta = getMeta(table);
      let inputRows: Row[] = [];
      let conflictMode: 'error' | 'nothing' | 'update' = 'error';
      let conflictTargetProps: string[] | null = null;
      let conflictSet: Row = {};
      let returnFields: Record<string, unknown> | undefined;
      let shouldReturn = false;

      const execute = (): Row[] => {
        const state = getState();
        const tableRows = state.tables[meta.name];
        const affected: Row[] = [];

        for (const raw of inputRows) {
          const candidate = applyDefaults(raw, meta, state);
          const setsToCheck = conflictTargetProps ? [conflictTargetProps] : meta.uniqueSets;
          const conflict = findConflictingRow(tableRows, candidate, setsToCheck);

          if (conflict) {
            if (conflictMode === 'nothing') {
              continue;
            }
            if (conflictMode === 'update') {
              Object.assign(conflict, conflictSet);
              affected.push(conflict);
              continue;
            }
            const err = new Error(`duplicate key value violates unique constraint on ${meta.name}`);
            (err as Error & { code?: string }).code = '23505';
            throw err;
          }

          tableRows.push(candidate);
          affected.push(candidate);
        }

        setState(state);
        return shouldReturn ? affected.map((r) => projectFields(r, returnFields)) : [];
      };

      const chain = {
        values(vals: Row | Row[]) {
          inputRows = Array.isArray(vals) ? vals : [vals];
          return chain;
        },
        onConflictDoNothing() {
          conflictMode = 'nothing';
          return chain;
        },
        onConflictDoUpdate(opts: { target: unknown; set: Row }) {
          conflictMode = 'update';
          conflictTargetProps = getConflictTargetProps(opts.target, meta);
          conflictSet = opts.set;
          return chain;
        },
        returning(fields?: Record<string, unknown>) {
          shouldReturn = true;
          returnFields = fields;
          return chain;
        },
        then<TResult1 = Row[], TResult2 = never>(
          onfulfilled?: ((value: Row[]) => TResult1 | PromiseLike<TResult1>) | null,
          onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null
        ) {
          return Promise.resolve().then(execute).then(onfulfilled, onrejected);
        },
      };
      return chain;
    },

    update(table: unknown) {
      const meta = getMeta(table);
      let patch: Row = {};
      let whereExpr: SQL | undefined;
      let returnFields: Record<string, unknown> | undefined;
      let shouldReturn = false;

      const execute = (): Row[] => {
        const state = getState();
        const tableRows = state.tables[meta.name];
        const updated: Row[] = [];
        for (const row of tableRows) {
          if (evaluateCondition(whereExpr, row, meta)) {
            Object.assign(row, patch);
            updated.push(row);
          }
        }
        if (updated.length > 0) {
          setState(state);
        }
        return shouldReturn ? updated.map((r) => projectFields(r, returnFields)) : [];
      };

      const chain = {
        set(values: Row) {
          patch = values;
          return chain;
        },
        where(cond: SQL) {
          whereExpr = cond;
          return chain;
        },
        returning(fields?: Record<string, unknown>) {
          shouldReturn = true;
          returnFields = fields;
          return chain;
        },
        then<TResult1 = Row[], TResult2 = never>(
          onfulfilled?: ((value: Row[]) => TResult1 | PromiseLike<TResult1>) | null,
          onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null
        ) {
          return Promise.resolve().then(execute).then(onfulfilled, onrejected);
        },
      };
      return chain;
    },

    delete(table: unknown) {
      const meta = getMeta(table);
      let whereExpr: SQL | undefined;

      const execute = (): Row[] => {
        const state = getState();
        const tableRows = state.tables[meta.name];
        const deleted: Row[] = [];
        const kept: Row[] = [];
        for (const row of tableRows) {
          if (evaluateCondition(whereExpr, row, meta)) {
            deleted.push(row);
          } else {
            kept.push(row);
          }
        }
        state.tables[meta.name] = kept;
        cascadeDelete(state, meta.name, deleted);
        if (deleted.length > 0) {
          setState(state);
        }
        return deleted;
      };

      const chain = {
        where(cond: SQL) {
          whereExpr = cond;
          return chain;
        },
        then<TResult1 = Row[], TResult2 = never>(
          onfulfilled?: ((value: Row[]) => TResult1 | PromiseLike<TResult1>) | null,
          onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null
        ) {
          return Promise.resolve().then(execute).then(onfulfilled, onrejected);
        },
      };
      return chain;
    },
  };

  return {
    ...baseExecutor,
    async transaction<T>(fn: (tx: typeof baseExecutor) => Promise<T>): Promise<T> {
      const snapshot = cloneState(getState());
      let txState = cloneState(snapshot);
      const txExecutor = buildExecutor(
        () => txState,
        (next) => {
          txState = next;
        }
      );
      try {
        const result = await fn(txExecutor);
        setState(txState);
        return result;
      } catch (err) {
        setState(snapshot);
        throw err;
      }
    },
  };
}

function persistState(state: StoreState) {
  try {
    fs.writeFileSync(MOCK_DB_FILE, JSON.stringify(state), 'utf8');
  } catch {
    // Ignore persistence errors in read-only filesystems
  }
}

function loadPersistedState(): StoreState {
  const initial = createInitialState();
  try {
    if (!fs.existsSync(MOCK_DB_FILE)) return initial;
    const raw = JSON.parse(fs.readFileSync(MOCK_DB_FILE, 'utf8')) as Partial<StoreState>;
    if (!raw.tables || !raw.sequences) return initial;
    for (const tableName of Object.keys(initial.tables)) {
      const loadedRows = Array.isArray(raw.tables[tableName]) ? raw.tables[tableName] : [];
      initial.tables[tableName] = loadedRows.map((row) => {
        const revived = { ...row };
        if (typeof revived.createdAt === 'string') revived.createdAt = new Date(revived.createdAt);
        if (typeof revived.updatedAt === 'string') revived.updatedAt = new Date(revived.updatedAt);
        return revived;
      });
      if (typeof raw.sequences[tableName] === 'number') {
        initial.sequences[tableName] = raw.sequences[tableName];
      }
    }
  } catch {
    return createInitialState();
  }
  return initial;
}

declare global {
  var _mockDbState: StoreState | undefined;
}

export function createMockDb() {
  if (!global._mockDbState) {
    global._mockDbState = loadPersistedState();
  }
  return buildExecutor(
    () => global._mockDbState!,
    (next) => {
      global._mockDbState = next;
      persistState(next);
    }
  );
}
