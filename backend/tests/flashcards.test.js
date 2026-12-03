const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');

const { createMockDb, generateObjectId } = require('./helpers/mockDb');
const { startTestServer } = require('./helpers/testServer');

describe('Flashcards API', () => {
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
    db.seed('subjects', [
      { name: 'DBMS', normalizedName: 'dbms' },
      { name: 'Operating Systems', normalizedName: 'operating systems' }
    ]);
  });

  it('creates a flashcard with canonical subject name and lists flashcards', async () => {
    const createRes = await server.request('POST', '/api/flashcards', {
      question: '  What is ACID? ',
      answer: ' Atomicity, Consistency, Isolation, Durability ',
      subject: ' dbms '
    });

    assert.equal(createRes.status, 201);
    assert.equal(createRes.data.subject, 'DBMS');
    assert.equal(createRes.data.question, 'What is ACID?');

    const listRes = await server.request('GET', '/api/flashcards');
    assert.equal(listRes.status, 200);
    assert.equal(listRes.data.length, 1);
  });

  it('updates flashcard content, toggles status, and deletes flashcard', async () => {
    const cardId = generateObjectId();
    db.seed('flashcards', [
      { _id: cardId, question: 'Q', answer: 'A', subject: 'DBMS', status: 'needs-revision' }
    ]);

    const updateRes = await server.request('PUT', `/api/flashcards/${cardId}`, {
      question: 'What is a process?',
      answer: 'A program in execution.',
      subject: 'operating systems'
    });
    assert.equal(updateRes.status, 200);
    assert.equal(updateRes.data.subject, 'Operating Systems');

    const statusRes = await server.request('PATCH', `/api/flashcards/${cardId}/status`, {
      status: 'known'
    });
    assert.equal(statusRes.status, 200);
    assert.equal(statusRes.data.status, 'known');

    const delRes = await server.request('DELETE', `/api/flashcards/${cardId}`);
    assert.equal(delRes.status, 200);
    assert.equal(db.getCollection('flashcards').length, 0);
  });

  it('validates flashcard input, status enum, invalid IDs, and missing resources', async () => {
    const invalidCreate = await server.request('POST', '/api/flashcards', {
      question: '',
      answer: 'Answer',
      subject: 'DBMS'
    });
    assert.equal(invalidCreate.status, 400);

    const unknownSubject = await server.request('POST', '/api/flashcards', {
      question: 'Q',
      answer: 'A',
      subject: 'History'
    });
    assert.equal(unknownSubject.status, 400);

    const badId = await server.request('PATCH', '/api/flashcards/invalid-id/status', {
      status: 'known'
    });
    assert.equal(badId.status, 400);

    const missingId = generateObjectId();
    const badStatus = await server.request('PATCH', `/api/flashcards/${missingId}/status`, {
      status: 'mastered'
    });
    assert.equal(badStatus.status, 400);

    assert.equal(
      (await server.request('PATCH', `/api/flashcards/${missingId}/status`, { status: 'known' })).status,
      404
    );
    assert.equal(
      (
        await server.request('PUT', `/api/flashcards/${missingId}`, {
          question: 'Q',
          answer: 'A',
          subject: 'DBMS'
        })
      ).status,
      404
    );
    assert.equal((await server.request('DELETE', `/api/flashcards/${missingId}`)).status, 404);
  });
});
