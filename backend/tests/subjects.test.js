const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');

const { createMockDb, generateObjectId } = require('./helpers/mockDb');
const { startTestServer } = require('./helpers/testServer');

describe('Health Check & Subjects API', () => {
  let db;
  let server;

  before(async () => {
    db = createMockDb();
    server = await startTestServer();
  });

  after(async () => {
    await server.close();
    db.restore();
  });

  beforeEach(() => {
    db.reset();
  });

  it('GET / returns backend health status with disconnected database in unit tests', async () => {
    const res = await server.request('GET', '/');
    assert.equal(res.status, 200);
    assert.equal(res.data.message, 'ReviseMate backend is running!');
    assert.equal(res.data.database, 'disconnected');
  });

  it('POST /api/subjects creates a trimmed subject and GET /api/subjects lists subjects sorted by name', async () => {
    const c1 = await server.request('POST', '/api/subjects', { name: '  Operating Systems  ' });
    assert.equal(c1.status, 201);
    assert.equal(c1.data.name, 'Operating Systems');
    assert.equal(c1.data.normalizedName, 'operating systems');

    const c2 = await server.request('POST', '/api/subjects', { name: 'Computer Networks' });
    assert.equal(c2.status, 201);

    const list = await server.request('GET', '/api/subjects');
    assert.equal(list.status, 200);
    assert.deepEqual(
      list.data.map((s) => s.name),
      ['Computer Networks', 'Operating Systems']
    );
  });

  it('POST /api/subjects rejects empty, overlong, and duplicate subjects', async () => {
    const emptyRes = await server.request('POST', '/api/subjects', { name: '   ' });
    assert.equal(emptyRes.status, 400);

    const longRes = await server.request('POST', '/api/subjects', { name: 'A'.repeat(101) });
    assert.equal(longRes.status, 400);

    await server.request('POST', '/api/subjects', { name: 'DBMS' });
    const dupRes = await server.request('POST', '/api/subjects', { name: '  dbms  ' });
    assert.equal(dupRes.status, 409);
    assert.equal(dupRes.data.message, 'This subject already exists.');
  });

  it('DELETE /api/subjects/:id validates ID, handles missing subject, and deletes existing subject', async () => {
    const badId = await server.request('DELETE', '/api/subjects/not-an-id');
    assert.equal(badId.status, 400);

    const missing = await server.request('DELETE', `/api/subjects/${generateObjectId()}`);
    assert.equal(missing.status, 404);

    const created = await server.request('POST', '/api/subjects', { name: 'DBMS' });
    const deleted = await server.request('DELETE', `/api/subjects/${created.data._id}`);
    assert.equal(deleted.status, 200);
    assert.equal(deleted.data.message, 'Subject deleted successfully.');
    assert.equal(db.getCollection('subjects').length, 0);
  });

  describe('PUT /api/subjects/:id rename transaction', () => {
    it('validates ID, body, and missing subject', async () => {
      const badId = await server.request('PUT', '/api/subjects/bad-id', { name: 'OS' });
      assert.equal(badId.status, 400);

      const badName = await server.request('PUT', `/api/subjects/${generateObjectId()}`, { name: '' });
      assert.equal(badName.status, 400);

      const missing = await server.request('PUT', `/api/subjects/${generateObjectId()}`, { name: 'OS' });
      assert.equal(missing.status, 404);
    });

    it('renames subject and cascades sequentially across all six collections in one committed transaction', async () => {
      const subjectId = generateObjectId();
      db.seed('subjects', [{ _id: subjectId, name: 'C++', normalizedName: 'c++' }]);
      db.seed('notes', [
        { title: 'Pointers', subject: 'C++', content: 'Memory addresses' },
        { title: 'Legacy', subject: '  c++ ', content: 'Legacy casing' },
        { title: 'Other', subject: 'C++ Advanced', content: 'Unrelated subject' }
      ]);
      db.seed('flashcards', [{ question: 'Q', answer: 'A', subject: 'c++' }]);
      db.seed('mindmaps', [{ subject: 'C++', centralTopic: 'C++', topics: [] }]);
      db.seed('quizquestions', [
        { subject: 'C++', question: 'Q1', options: ['A', 'B', 'C', 'D'], correctAnswer: 'A', explanation: 'E' }
      ]);
      db.seed('quizattempts', [{ subject: 'C++', score: 1, totalQuestions: 1 }]);
      db.seed('generatedquizzes', [
        { title: 'Gen', subject: 'C++', sourceType: 'text', questions: [] }
      ]);

      const res = await server.request('PUT', `/api/subjects/${subjectId}`, { name: 'C (.NET)' });
      assert.equal(res.status, 200);
      assert.equal(res.data.name, 'C (.NET)');
      assert.equal(res.data.normalizedName, 'c (.net)');

      const stats = db.getSessionStats();
      assert.equal(stats.committed, 1);
      assert.equal(stats.aborted, 0);
      assert.equal(stats.ended, stats.started);
      assert.equal(stats.concurrentCallsDetected, false);

      const notes = db.getCollection('notes');
      assert.equal(notes[0].subject, 'C (.NET)');
      assert.equal(notes[1].subject, 'C (.NET)');
      assert.equal(notes[2].subject, 'C++ Advanced');

      assert.equal(db.getCollection('flashcards')[0].subject, 'C (.NET)');
      assert.equal(db.getCollection('mindmaps')[0].subject, 'C (.NET)');
      assert.equal(db.getCollection('quizquestions')[0].subject, 'C (.NET)');
      assert.equal(db.getCollection('quizattempts')[0].subject, 'C (.NET)');
      assert.equal(db.getCollection('generatedquizzes')[0].subject, 'C (.NET)');
    });

    it('normalizes legacy casing/whitespace variations on same-name save without touching unrelated records', async () => {
      const subjectId = generateObjectId();
      db.seed('subjects', [{ _id: subjectId, name: 'C (.NET)', normalizedName: 'c (.net)' }]);
      db.seed('notes', [
        { title: 'Canonical', subject: 'C (.NET)', content: 'Already clean' },
        { title: 'Legacy', subject: ' c (.net) ', content: 'Needs cleanup' },
        { title: 'Unrelated', subject: 'C (NET)', content: 'Must not match' }
      ]);
      db.seed('mindmaps', [{ subject: 'c (.net)', centralTopic: 'C (.NET)', topics: [] }]);

      const res = await server.request('PUT', `/api/subjects/${subjectId}`, { name: 'C (.NET)' });
      assert.equal(res.status, 200);

      const notes = db.getCollection('notes');
      assert.equal(notes[0].subject, 'C (.NET)');
      assert.equal(notes[1].subject, 'C (.NET)');
      assert.equal(notes[2].subject, 'C (NET)');
      assert.equal(db.getCollection('mindmaps')[0].subject, 'C (.NET)');
    });

    it('rejects duplicate Subject name with 409 and aborts without touching child collections', async () => {
      const id1 = generateObjectId();
      const id2 = generateObjectId();
      db.seed('subjects', [
        { _id: id1, name: 'DBMS', normalizedName: 'dbms' },
        { _id: id2, name: 'Operating Systems', normalizedName: 'operating systems' }
      ]);
      db.seed('notes', [{ title: 'N1', subject: 'DBMS', content: 'Data' }]);

      const res = await server.request('PUT', `/api/subjects/${id1}`, { name: 'operating systems' });
      assert.equal(res.status, 409);
      assert.equal(res.data.message, 'This subject already exists.');
      assert.equal(db.getSessionStats().aborted, 1);
      assert.equal(db.getCollection('notes')[0].subject, 'DBMS');
    });

    it('detects duplicate legacy MindMaps and target MindMap conflicts with distinct 409 errors', async () => {
      const id1 = generateObjectId();
      db.seed('subjects', [{ _id: id1, name: 'DBMS', normalizedName: 'dbms' }]);
      db.seed('mindmaps', [
        { subject: 'DBMS', centralTopic: 'A', topics: [] },
        { subject: 'dbms', centralTopic: 'B', topics: [] }
      ]);

      const dupMapsRes = await server.request('PUT', `/api/subjects/${id1}`, { name: 'Database Systems' });
      assert.equal(dupMapsRes.status, 409);
      assert.match(dupMapsRes.data.message, /multiple mind maps/i);
      assert.equal(db.getCollection('subjects')[0].name, 'DBMS');
      assert.equal(db.getCollection('mindmaps').length, 2);

      db.reset();
      db.seed('subjects', [{ _id: id1, name: 'DBMS', normalizedName: 'dbms' }]);
      db.seed('mindmaps', [
        { subject: 'DBMS', centralTopic: 'Source', topics: [] },
        { subject: 'Database Systems', centralTopic: 'Orphan', topics: [] }
      ]);

      const conflictRes = await server.request('PUT', `/api/subjects/${id1}`, { name: 'Database Systems' });
      assert.equal(conflictRes.status, 409);
      assert.match(conflictRes.data.message, /mind map already exists/i);
      assert.equal(db.getCollection('subjects')[0].name, 'DBMS');
    });

    it('rolls back Subject and earlier collection updates if a later cascade update fails', async () => {
      const id1 = generateObjectId();
      db.seed('subjects', [{ _id: id1, name: 'DBMS', normalizedName: 'dbms' }]);
      db.seed('notes', [{ title: 'N1', subject: 'DBMS', content: 'Body' }]);
      db.seed('flashcards', [{ question: 'Q', answer: 'A', subject: 'DBMS' }]);
      db.seed('mindmaps', [{ subject: 'DBMS', centralTopic: 'DBMS', topics: [] }]);
      db.seed('quizquestions', [
        { subject: 'DBMS', question: 'Q', options: ['1', '2', '3', '4'], correctAnswer: '1', explanation: 'E' }
      ]);

      db.setFault('quizquestions', 'updateMany', async () => {
        throw new Error('Simulated mid-transaction failure');
      });

      const res = await server.request('PUT', `/api/subjects/${id1}`, { name: 'Database Systems' });
      assert.equal(res.status, 500);
      assert.equal(res.data.message, 'Failed to update subject.');

      const stats = db.getSessionStats();
      assert.equal(stats.aborted, 1);
      assert.equal(stats.committed, 0);
      assert.equal(stats.ended, stats.started);

      // Verify full rollback across Subject and collections updated before the fault
      assert.equal(db.getCollection('subjects')[0].name, 'DBMS');
      assert.equal(db.getCollection('notes')[0].subject, 'DBMS');
      assert.equal(db.getCollection('flashcards')[0].subject, 'DBMS');
      assert.equal(db.getCollection('mindmaps')[0].subject, 'DBMS');
    });
  });
});
