import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DEFAULT_STORE_FILE = path.resolve(__dirname, '../../.dev-firestore.json');

// Sentinel FieldValue markers mimicking firebase-admin/firestore
const INCREMENT_SYM = '__fv_increment__';
const SERVER_TS_SYM = '__fv_server_timestamp__';
const ARRAY_UNION_SYM = '__fv_array_union__';
const DELETE_SYM = '__fv_delete__';

export const LocalFieldValue = {
  increment: (n) => ({ [INCREMENT_SYM]: Number(n) }),
  serverTimestamp: () => ({ [SERVER_TS_SYM]: true }),
  arrayUnion: (...elements) => ({ [ARRAY_UNION_SYM]: elements }),
  delete: () => ({ [DELETE_SYM]: true }),
};

export class LocalTimestamp {
  constructor(ms) {
    this._ms = typeof ms === 'number' ? ms : Date.now();
  }
  toDate() {
    return new Date(this._ms);
  }
  toMillis() {
    return this._ms;
  }
  toISOString() {
    return new Date(this._ms).toISOString();
  }
  toJSON() {
    return new Date(this._ms).toISOString();
  }
  static now() {
    return new LocalTimestamp(Date.now());
  }
  static fromDate(date) {
    return new LocalTimestamp(date instanceof Date ? date.getTime() : new Date(date).getTime());
  }
  static fromMillis(ms) {
    return new LocalTimestamp(ms);
  }
}

function deepClone(val) {
  if (val === null || val === undefined) return val;
  if (val instanceof Date) return val.toISOString();
  if (val instanceof LocalTimestamp) return val.toISOString();
  if (Array.isArray(val)) return val.map(deepClone);
  if (typeof val === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(val)) {
      out[k] = deepClone(v);
    }
    return out;
  }
  return val;
}

function getNestedValue(obj, dotPath) {
  const parts = dotPath.split('.');
  let curr = obj;
  for (const p of parts) {
    if (curr === null || curr === undefined || typeof curr !== 'object') return undefined;
    curr = curr[p];
  }
  return curr;
}

function setNestedValue(obj, dotPath, value) {
  const parts = dotPath.split('.');
  let curr = obj;
  for (let i = 0; i < parts.length - 1; i++) {
    const p = parts[i];
    if (curr[p] === undefined || curr[p] === null || typeof curr[p] !== 'object') {
      curr[p] = {};
    }
    curr = curr[p];
  }
  const last = parts[parts.length - 1];
  if (value && typeof value === 'object' && value[DELETE_SYM]) {
    delete curr[last];
  } else {
    curr[last] = value;
  }
}

function applyFieldTransforms(existing, incoming, isMerge = false) {
  const base = isMerge && existing && typeof existing === 'object' ? deepClone(existing) : {};

  function resolveValue(prevVal, newVal) {
    if (newVal === null || newVal === undefined) return newVal;
    if (newVal instanceof Date) return newVal.toISOString();
    if (newVal instanceof LocalTimestamp) return newVal.toISOString();
    if (typeof newVal === 'object' && !Array.isArray(newVal)) {
      if (SERVER_TS_SYM in newVal) {
        return new Date().toISOString();
      }
      if (INCREMENT_SYM in newVal) {
        return Number(prevVal || 0) + Number(newVal[INCREMENT_SYM]);
      }
      if (ARRAY_UNION_SYM in newVal) {
        const arr = Array.isArray(prevVal) ? [...prevVal] : [];
        for (const item of newVal[ARRAY_UNION_SYM]) {
          const serialized = JSON.stringify(item);
          if (!arr.some((x) => JSON.stringify(x) === serialized)) {
            arr.push(deepClone(item));
          }
        }
        return arr;
      }
      if (DELETE_SYM in newVal) {
        return { [DELETE_SYM]: true };
      }
      const target = isMerge && prevVal && typeof prevVal === 'object' && !Array.isArray(prevVal)
        ? deepClone(prevVal)
        : {};
      for (const [k, v] of Object.entries(newVal)) {
        const resolved = resolveValue(target[k], v);
        if (resolved && typeof resolved === 'object' && resolved[DELETE_SYM]) {
          delete target[k];
        } else {
          target[k] = resolved;
        }
      }
      return target;
    }
    if (Array.isArray(newVal)) {
      return newVal.map((item) => resolveValue(undefined, item));
    }
    return newVal;
  }

  for (const [k, v] of Object.entries(incoming || {})) {
    if (k.includes('.')) {
      const prev = getNestedValue(base, k);
      const resolved = resolveValue(prev, v);
      setNestedValue(base, k, resolved);
    } else {
      const resolved = resolveValue(base[k], v);
      if (resolved && typeof resolved === 'object' && resolved[DELETE_SYM]) {
        delete base[k];
      } else {
        base[k] = resolved;
      }
    }
  }
  return base;
}

function compareValues(a, b) {
  if (a === b) return 0;
  if (a === undefined || a === null) return -1;
  if (b === undefined || b === null) return 1;
  if (typeof a === 'number' && typeof b === 'number') return a - b;
  return String(a).localeCompare(String(b));
}

function matchesFilter(docData, { field, op, value }) {
  const actual = getNestedValue(docData, field);
  const normValue = value instanceof Date || value instanceof LocalTimestamp ? value.toISOString() : value;
  switch (op) {
    case '==':
      return actual === normValue;
    case '!=':
      return actual !== normValue;
    case '<':
      return actual !== undefined && compareValues(actual, normValue) < 0;
    case '<=':
      return actual !== undefined && compareValues(actual, normValue) <= 0;
    case '>':
      return actual !== undefined && compareValues(actual, normValue) > 0;
    case '>=':
      return actual !== undefined && compareValues(actual, normValue) >= 0;
    case 'in':
      return Array.isArray(normValue) && normValue.includes(actual);
    case 'not-in':
      return Array.isArray(normValue) && !normValue.includes(actual);
    case 'array-contains':
      return Array.isArray(actual) && actual.includes(normValue);
    case 'array-contains-any':
      return Array.isArray(actual) && Array.isArray(normValue) && normValue.some((v) => actual.includes(v));
    default:
      throw new Error(`Unsupported Firestore query operator: ${op}`);
  }
}

class LocalDocumentSnapshot {
  constructor(ref, data) {
    this.ref = ref;
    this.id = ref.id;
    this.exists = data !== undefined;
    this._data = data !== undefined ? deepClone(data) : undefined;
  }
  data() {
    return this.exists ? deepClone(this._data) : undefined;
  }
  get(field) {
    return this.exists ? getNestedValue(this._data, field) : undefined;
  }
}

class LocalQuerySnapshot {
  constructor(docs) {
    this.docs = docs;
    this.size = docs.length;
    this.empty = docs.length === 0;
  }
  forEach(cb) {
    this.docs.forEach(cb);
  }
}

class LocalDocumentReference {
  constructor(store, fullPath) {
    this._store = store;
    this.path = fullPath;
    const parts = fullPath.split('/');
    this.id = parts[parts.length - 1];
    this.parentPath = parts.slice(0, -1).join('/');
  }
  get parent() {
    return new LocalCollectionReference(this._store, this.parentPath);
  }
  collection(subcollectionName) {
    return new LocalCollectionReference(this._store, `${this.path}/${subcollectionName}`);
  }
  async get() {
    const raw = this._store._getDoc(this.path);
    return new LocalDocumentSnapshot(this, raw);
  }
  async set(data, options = {}) {
    this._store._setDoc(this.path, data, Boolean(options.merge));
    this._store._persist();
  }
  async update(data) {
    const existing = this._store._getDoc(this.path);
    if (!existing) {
      const err = new Error(`NOT_FOUND: No document to update at ${this.path}`);
      err.code = 5;
      throw err;
    }
    this._store._setDoc(this.path, data, true);
    this._store._persist();
  }
  async delete() {
    this._store._deleteDoc(this.path);
    this._store._persist();
  }
}

class LocalQuery {
  constructor(store, collectionPath, isGroup = false, filters = [], orders = [], limitCount = null, cursorDoc = null) {
    this._store = store;
    this._collectionPath = collectionPath;
    this._isGroup = isGroup;
    this._filters = filters;
    this._orders = orders;
    this._limit = limitCount;
    this._cursorDoc = cursorDoc;
  }
  where(field, op, value) {
    return new LocalQuery(
      this._store,
      this._collectionPath,
      this._isGroup,
      [...this._filters, { field, op, value }],
      this._orders,
      this._limit,
      this._cursorDoc
    );
  }
  orderBy(field, direction = 'asc') {
    return new LocalQuery(
      this._store,
      this._collectionPath,
      this._isGroup,
      this._filters,
      [...this._orders, { field, direction: direction.toLowerCase() }],
      this._limit,
      this._cursorDoc
    );
  }
  limit(n) {
    return new LocalQuery(
      this._store,
      this._collectionPath,
      this._isGroup,
      this._filters,
      this._orders,
      Number(n),
      this._cursorDoc
    );
  }
  startAfter(docSnapOrValue) {
    return new LocalQuery(
      this._store,
      this._collectionPath,
      this._isGroup,
      this._filters,
      this._orders,
      this._limit,
      docSnapOrValue
    );
  }
  async get() {
    let entries = this._store._listCollection(this._collectionPath, this._isGroup);
    for (const f of this._filters) {
      entries = entries.filter((entry) => matchesFilter(entry.data, f));
    }
    if (this._orders.length > 0) {
      entries.sort((a, b) => {
        for (const { field, direction } of this._orders) {
          const av = field === '__name__' ? a.id : getNestedValue(a.data, field);
          const bv = field === '__name__' ? b.id : getNestedValue(b.data, field);
          const cmp = compareValues(av, bv);
          if (cmp !== 0) return direction === 'desc' ? -cmp : cmp;
        }
        return a.id.localeCompare(b.id);
      });
    }
    if (this._cursorDoc) {
      const cursorPath = this._cursorDoc.ref ? this._cursorDoc.ref.path : null;
      if (cursorPath) {
        const idx = entries.findIndex((e) => e.path === cursorPath);
        if (idx >= 0) entries = entries.slice(idx + 1);
      } else if (this._orders.length > 0) {
        const { field, direction } = this._orders[0];
        entries = entries.filter((e) => {
          const val = getNestedValue(e.data, field);
          const cmp = compareValues(val, this._cursorDoc);
          return direction === 'desc' ? cmp < 0 : cmp > 0;
        });
      }
    }
    if (this._limit !== null && this._limit >= 0) {
      entries = entries.slice(0, this._limit);
    }
    const snaps = entries.map(
      (e) => new LocalDocumentSnapshot(new LocalDocumentReference(this._store, e.path), e.data)
    );
    return new LocalQuerySnapshot(snaps);
  }
}

class LocalCollectionReference extends LocalQuery {
  constructor(store, fullPath) {
    super(store, fullPath, false);
    this.path = fullPath;
    const parts = fullPath.split('/');
    this.id = parts[parts.length - 1];
  }
  doc(docId) {
    const id = docId || crypto.randomBytes(10).toString('hex');
    return new LocalDocumentReference(this._store, `${this.path}/${id}`);
  }
  async add(data) {
    const ref = this.doc();
    await ref.set(data);
    return ref;
  }
}

export class LocalFirestore {
  constructor({ persistToDisk = false, filePath = DEFAULT_STORE_FILE } = {}) {
    this._persistToDisk = persistToDisk;
    this._filePath = filePath;
    this._docs = new Map();
    this._txChain = Promise.resolve();
    if (this._persistToDisk && fs.existsSync(this._filePath)) {
      try {
        const raw = JSON.parse(fs.readFileSync(this._filePath, 'utf8'));
        for (const [k, v] of Object.entries(raw || {})) {
          this._docs.set(k, v);
        }
      } catch {
        this._docs = new Map();
      }
    }
  }

  _persist() {
    if (!this._persistToDisk) return;
    const obj = Object.fromEntries(this._docs.entries());
    fs.writeFileSync(this._filePath, JSON.stringify(obj, null, 2), 'utf8');
  }

  _getDoc(fullPath) {
    return this._docs.get(fullPath);
  }

  _setDoc(fullPath, data, merge = false) {
    const existing = this._docs.get(fullPath);
    const next = applyFieldTransforms(existing, data, merge);
    this._docs.set(fullPath, next);
  }

  _deleteDoc(fullPath) {
    this._docs.delete(fullPath);
  }

  _listCollection(collectionPath, isGroup = false) {
    const out = [];
    for (const [docPath, data] of this._docs.entries()) {
      const parts = docPath.split('/');
      if (parts.length < 2 || parts.length % 2 !== 0) continue;
      if (isGroup) {
        const parentColName = parts[parts.length - 2];
        if (parentColName === collectionPath) {
          out.push({ path: docPath, id: parts[parts.length - 1], data });
        }
      } else {
        const parentPath = parts.slice(0, -1).join('/');
        if (parentPath === collectionPath) {
          out.push({ path: docPath, id: parts[parts.length - 1], data });
        }
      }
    }
    return out;
  }

  collection(collectionPath) {
    return new LocalCollectionReference(this, collectionPath.replace(/^\/+|\/+$/g, ''));
  }

  collectionGroup(collectionId) {
    return new LocalQuery(this, collectionId, true);
  }

  doc(docPath) {
    return new LocalDocumentReference(this, docPath.replace(/^\/+|\/+$/g, ''));
  }

  batch() {
    const ops = [];
    return {
      set: (ref, data, options) => ops.push({ type: 'set', ref, data, options }),
      update: (ref, data) => ops.push({ type: 'update', ref, data }),
      delete: (ref) => ops.push({ type: 'delete', ref }),
      commit: async () => {
        for (const op of ops) {
          if (op.type === 'set') this._setDoc(op.ref.path, op.data, Boolean(op.options?.merge));
          if (op.type === 'update') {
            if (!this._getDoc(op.ref.path)) throw new Error(`NOT_FOUND: ${op.ref.path}`);
            this._setDoc(op.ref.path, op.data, true);
          }
          if (op.type === 'delete') this._deleteDoc(op.ref.path);
        }
        this._persist();
      },
    };
  }

  // Serialized atomic transaction with full rollback on failure
  async runTransaction(updateFunction) {
    let release;
    const prev = this._txChain;
    this._txChain = new Promise((resolve) => {
      release = resolve;
    });
    await prev;

    const snapshotBackup = new Map();
    for (const [k, v] of this._docs.entries()) {
      snapshotBackup.set(k, deepClone(v));
    }

    const stagedOps = [];
    const tx = {
      get: async (refOrQuery) => {
        if (refOrQuery instanceof LocalDocumentReference) {
          return refOrQuery.get();
        }
        return refOrQuery.get();
      },
      set: (ref, data, options = {}) => {
        stagedOps.push({ type: 'set', ref, data, options });
        return tx;
      },
      create: (ref, data) => {
        if (this._getDoc(ref.path)) {
          const err = new Error(`ALREADY_EXISTS: ${ref.path}`);
          err.code = 6;
          throw err;
        }
        stagedOps.push({ type: 'set', ref, data, options: { merge: false } });
        return tx;
      },
      update: (ref, data) => {
        stagedOps.push({ type: 'update', ref, data });
        return tx;
      },
      delete: (ref) => {
        stagedOps.push({ type: 'delete', ref });
        return tx;
      },
    };

    try {
      const result = await updateFunction(tx);
      for (const op of stagedOps) {
        if (op.type === 'set') {
          this._setDoc(op.ref.path, op.data, Boolean(op.options?.merge));
        } else if (op.type === 'update') {
          if (!this._getDoc(op.ref.path)) {
            throw new Error(`NOT_FOUND: No document to update at ${op.ref.path}`);
          }
          this._setDoc(op.ref.path, op.data, true);
        } else if (op.type === 'delete') {
          this._deleteDoc(op.ref.path);
        }
      }
      this._persist();
      return result;
    } catch (err) {
      this._docs = snapshotBackup;
      throw err;
    } finally {
      release();
    }
  }

  reset() {
    this._docs.clear();
    if (this._persistToDisk && fs.existsSync(this._filePath)) {
      fs.unlinkSync(this._filePath);
    }
  }
}
