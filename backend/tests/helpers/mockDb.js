const mongoose = require('mongoose');

const Subject = require('../../models/Subject');
const Note = require('../../models/Note');
const Flashcard = require('../../models/Flashcard');
const MindMap = require('../../models/MindMap');
const QuizQuestion = require('../../models/QuizQuestion');
const QuizAttempt = require('../../models/QuizAttempt');
const GeneratedQuiz = require('../../models/GeneratedQuiz');

const MODEL_ENTRIES = [
  ['subjects', Subject],
  ['notes', Note],
  ['flashcards', Flashcard],
  ['mindmaps', MindMap],
  ['quizquestions', QuizQuestion],
  ['quizattempts', QuizAttempt],
  ['generatedquizzes', GeneratedQuiz]
];

const MODEL_METHODS = [
  'find',
  'findOne',
  'findById',
  'exists',
  'countDocuments',
  'create',
  'findByIdAndUpdate',
  'findOneAndUpdate',
  'findByIdAndDelete',
  'findOneAndDelete',
  'updateMany'
];

function cloneDoc(doc) {
  return structuredClone(doc);
}

function generateObjectId() {
  return new mongoose.Types.ObjectId().toString();
}

function createDuplicateKeyError(message = 'E11000 duplicate key error') {
  const err = new Error(message);
  err.code = 11000;
  return err;
}

function matchesFieldCondition(docVal, condition) {
  if (condition instanceof RegExp) {
    return typeof docVal === 'string' && condition.test(docVal);
  }

  if (
    condition &&
    typeof condition === 'object' &&
    !Array.isArray(condition) &&
    !(condition instanceof Date)
  ) {
    if ('$regex' in condition) {
      const re =
        condition.$regex instanceof RegExp
          ? condition.$regex
          : new RegExp(condition.$regex, condition.$options || '');
      if (typeof docVal !== 'string' || !re.test(docVal)) {
        return false;
      }
    }

    if ('$ne' in condition) {
      if (String(docVal) === String(condition.$ne)) {
        return false;
      }
    }

    return true;
  }

  if (docVal !== undefined && condition !== undefined) {
    return String(docVal) === String(condition);
  }

  return docVal === condition;
}

function matchesQuery(doc, query = {}) {
  for (const [key, condition] of Object.entries(query)) {
    if (!matchesFieldCondition(doc[key], condition)) {
      return false;
    }
  }
  return true;
}

function projectDoc(doc, selectExpr) {
  if (!selectExpr || typeof selectExpr !== 'string') {
    return cloneDoc(doc);
  }

  const tokens = selectExpr.trim().split(/\s+/).filter(Boolean);
  const isExclusion = tokens.every((t) => t.startsWith('-'));
  const copy = cloneDoc(doc);

  if (isExclusion) {
    for (const token of tokens) {
      delete copy[token.slice(1)];
    }
    return copy;
  }

  const projected = { _id: copy._id };
  for (const token of tokens) {
    if (token in copy) {
      projected[token] = copy[token];
    }
  }
  return projected;
}

function sortDocs(docs, sortSpec) {
  if (!sortSpec || typeof sortSpec !== 'object') {
    return docs;
  }

  const entries = Object.entries(sortSpec);
  return [...docs].sort((a, b) => {
    for (const [field, dir] of entries) {
      const av = a[field];
      const bv = b[field];
      if (av === bv) continue;
      if (av === undefined) return 1;
      if (bv === undefined) return -1;
      if (av < bv) return dir < 0 ? 1 : -1;
      return dir < 0 ? -1 : 1;
    }
    return 0;
  });
}

function makeQuery(executor) {
  const state = {
    sortSpec: null,
    selectExpr: null,
    limitCount: null,
    sessionObj: null
  };

  const query = {
    sort(spec) {
      state.sortSpec = spec;
      return query;
    },
    select(expr) {
      state.selectExpr = expr;
      return query;
    },
    limit(n) {
      state.limitCount = n;
      return query;
    },
    session(s) {
      state.sessionObj = s;
      return query;
    },
    then(resolve, reject) {
      return Promise.resolve()
        .then(() => executor(state))
        .then(resolve, reject);
    }
  };

  return query;
}

function createMockDb() {
  const originals = new Map();
  const originalStartSession = mongoose.startSession;

  for (const [, Model] of MODEL_ENTRIES) {
    const saved = {};
    for (const method of MODEL_METHODS) {
      saved[method] = Model[method];
    }
    originals.set(Model, saved);
  }

  let stores = {};
  let faults = {};
  let sessionStats = {
    started: 0,
    committed: 0,
    aborted: 0,
    ended: 0,
    concurrentCallsDetected: false
  };

  function checkUniqueConstraints(collectionName, candidate, excludeId = null) {
    const list = stores[collectionName];
    if (collectionName === 'subjects') {
      const conflict = list.find(
        (item) =>
          item.normalizedName === candidate.normalizedName &&
          item._id !== excludeId
      );
      if (conflict) {
        throw createDuplicateKeyError('Duplicate subject normalizedName');
      }
    }

    if (collectionName === 'mindmaps') {
      const conflict = list.find(
        (item) => item.subject === candidate.subject && item._id !== excludeId
      );
      if (conflict) {
        throw createDuplicateKeyError('Duplicate mindmap subject');
      }
    }
  }

  function applyUpdatePayload(existing, updatePayload) {
    const next = cloneDoc(existing);
    if (updatePayload && '$set' in updatePayload) {
      Object.assign(next, cloneDoc(updatePayload.$set));
    } else {
      Object.assign(next, cloneDoc(updatePayload));
    }
    next.updatedAt = new Date().toISOString();
    return next;
  }

  function install() {
    let activeSessionCalls = 0;

    mongoose.startSession = async () => {
      sessionStats.started++;
      return {
        id: sessionStats.started,
        async withTransaction(fn) {
          const snapshot = structuredClone(stores);
          try {
            await fn();
            sessionStats.committed++;
          } catch (err) {
            stores = snapshot;
            sessionStats.aborted++;
            throw err;
          }
        },
        async endSession() {
          sessionStats.ended++;
        }
      };
    };

    for (const [collectionName, Model] of MODEL_ENTRIES) {
      const runFault = async (method, args) => {
        const faultFn = faults[`${collectionName}.${method}`];
        if (faultFn) {
          await faultFn(...args);
        }
      };

      const trackSession = (opts) => {
        if (opts && opts.session) {
          activeSessionCalls++;
          if (activeSessionCalls > 1) {
            sessionStats.concurrentCallsDetected = true;
          }
        }
      };

      const untrackSession = (opts) => {
        if (opts && opts.session) {
          activeSessionCalls--;
        }
      };

      Model.find = (filter = {}) =>
        makeQuery(async (state) => {
          await runFault('find', [filter]);
          let results = stores[collectionName]
            .filter((doc) => matchesQuery(doc, filter))
            .map((doc) => cloneDoc(doc));
          results = sortDocs(results, state.sortSpec);
          if (typeof state.limitCount === 'number') {
            results = results.slice(0, state.limitCount);
          }
          if (state.selectExpr) {
            results = results.map((doc) => projectDoc(doc, state.selectExpr));
          }
          return results;
        });

      Model.findOne = (filter = {}) =>
        makeQuery(async (state) => {
          await runFault('findOne', [filter]);
          const found = stores[collectionName].find((doc) =>
            matchesQuery(doc, filter)
          );
          if (!found) return null;
          return state.selectExpr
            ? projectDoc(found, state.selectExpr)
            : cloneDoc(found);
        });

      Model.findById = (id) =>
        makeQuery(async (state) => {
          await runFault('findById', [id]);
          const found = stores[collectionName].find(
            (doc) => String(doc._id) === String(id)
          );
          if (!found) return null;
          return state.selectExpr
            ? projectDoc(found, state.selectExpr)
            : cloneDoc(found);
        });

      Model.exists = async (filter = {}) => {
        await runFault('exists', [filter]);
        const found = stores[collectionName].find((doc) =>
          matchesQuery(doc, filter)
        );
        return found ? { _id: found._id } : null;
      };

      Model.countDocuments = (filter = {}) =>
        makeQuery(async () => {
          await runFault('countDocuments', [filter]);
          return stores[collectionName].filter((doc) =>
            matchesQuery(doc, filter)
          ).length;
        });

      Model.create = async (doc) => {
        await runFault('create', [doc]);
        const now = new Date().toISOString();
        const record = {
          _id: doc._id ? String(doc._id) : generateObjectId(),
          createdAt: now,
          updatedAt: now,
          ...cloneDoc(doc)
        };
        if (collectionName === 'flashcards' && !record.status) {
          record.status = 'needs-revision';
        }
        if (collectionName === 'generatedquizzes' && Array.isArray(record.questions)) {
          record.questions = record.questions.map((q) => ({
            _id: q._id ? String(q._id) : generateObjectId(),
            ...q
          }));
        }
        checkUniqueConstraints(collectionName, record);
        stores[collectionName].push(record);
        return cloneDoc(record);
      };

      Model.findByIdAndUpdate = async (id, updatePayload, opts = {}) => {
        trackSession(opts);
        try {
          await runFault('findByIdAndUpdate', [id, updatePayload, opts]);
          const index = stores[collectionName].findIndex(
            (doc) => String(doc._id) === String(id)
          );
          if (index === -1) return null;
          const updated = applyUpdatePayload(
            stores[collectionName][index],
            updatePayload
          );
          checkUniqueConstraints(collectionName, updated, updated._id);
          stores[collectionName][index] = updated;
          return cloneDoc(updated);
        } finally {
          untrackSession(opts);
        }
      };

      Model.findOneAndUpdate = async (filter, updatePayload, opts = {}) => {
        trackSession(opts);
        try {
          await runFault('findOneAndUpdate', [filter, updatePayload, opts]);
          const index = stores[collectionName].findIndex((doc) =>
            matchesQuery(doc, filter)
          );
          if (index === -1) {
            if (!opts.upsert) return null;
            const now = new Date().toISOString();
            const base = {
              _id: generateObjectId(),
              createdAt: now,
              updatedAt: now
            };
            const created = applyUpdatePayload(base, updatePayload);
            checkUniqueConstraints(collectionName, created);
            stores[collectionName].push(created);
            return cloneDoc(created);
          }

          const updated = applyUpdatePayload(
            stores[collectionName][index],
            updatePayload
          );
          checkUniqueConstraints(collectionName, updated, updated._id);
          stores[collectionName][index] = updated;
          return cloneDoc(updated);
        } finally {
          untrackSession(opts);
        }
      };

      Model.findByIdAndDelete = async (id) => {
        await runFault('findByIdAndDelete', [id]);
        const index = stores[collectionName].findIndex(
          (doc) => String(doc._id) === String(id)
        );
        if (index === -1) return null;
        const [removed] = stores[collectionName].splice(index, 1);
        return cloneDoc(removed);
      };

      Model.findOneAndDelete = async (filter) => {
        await runFault('findOneAndDelete', [filter]);
        const index = stores[collectionName].findIndex((doc) =>
          matchesQuery(doc, filter)
        );
        if (index === -1) return null;
        const [removed] = stores[collectionName].splice(index, 1);
        return cloneDoc(removed);
      };

      Model.updateMany = async (filter, updatePayload, opts = {}) => {
        trackSession(opts);
        try {
          await runFault('updateMany', [filter, updatePayload, opts]);
          let modifiedCount = 0;
          for (let i = 0; i < stores[collectionName].length; i++) {
            if (matchesQuery(stores[collectionName][i], filter)) {
              const updated = applyUpdatePayload(
                stores[collectionName][i],
                updatePayload
              );
              checkUniqueConstraints(collectionName, updated, updated._id);
              stores[collectionName][i] = updated;
              modifiedCount++;
            }
          }
          return { modifiedCount };
        } finally {
          untrackSession(opts);
        }
      };
    }
  }

  function reset() {
    stores = {};
    for (const [name] of MODEL_ENTRIES) {
      stores[name] = [];
    }
    faults = {};
    sessionStats = {
      started: 0,
      committed: 0,
      aborted: 0,
      ended: 0,
      concurrentCallsDetected: false
    };
  }

  function seed(collectionName, docs) {
    stores[collectionName] = docs.map((doc) => ({
      _id: doc._id ? String(doc._id) : generateObjectId(),
      createdAt: doc.createdAt || new Date().toISOString(),
      updatedAt: doc.updatedAt || new Date().toISOString(),
      ...cloneDoc(doc)
    }));
  }

  function getCollection(collectionName) {
    return cloneDoc(stores[collectionName] || []);
  }

  function setFault(collectionName, method, fn) {
    faults[`${collectionName}.${method}`] = fn;
  }

  function getSessionStats() {
    return { ...sessionStats };
  }

  function restore() {
    mongoose.startSession = originalStartSession;
    for (const [Model, saved] of originals.entries()) {
      for (const [method, fn] of Object.entries(saved)) {
        Model[method] = fn;
      }
    }
  }

  reset();
  install();

  return {
    reset,
    seed,
    getCollection,
    setFault,
    getSessionStats,
    restore
  };
}

module.exports = {
  createMockDb,
  generateObjectId
};
