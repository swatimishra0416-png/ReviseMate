const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');

const { createMockDb, generateObjectId } = require('./helpers/mockDb');
const { startTestServer } = require('./helpers/testServer');

describe('Notes API', () => {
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
      { name: 'Computer Networks', normalizedName: 'computer networks' }
    ]);
  });

  it('creates a note using the canonical Subject name and retrieves it', async () => {
    const createRes = await server.request('POST', '/api/notes', {
      title: '  Normalization  ',
      subject: ' dbms ',
      content: '  1NF, 2NF, 3NF  '
    });

    assert.equal(createRes.status, 201);
    assert.equal(createRes.data.title, 'Normalization');
    assert.equal(createRes.data.subject, 'DBMS');
    assert.equal(createRes.data.content, '1NF, 2NF, 3NF');

    const listRes = await server.request('GET', '/api/notes');
    assert.equal(listRes.status, 200);
    assert.equal(listRes.data.length, 1);

    const oneRes = await server.request('GET', `/api/notes/${createRes.data._id}`);
    assert.equal(oneRes.status, 200);
    assert.equal(oneRes.data.title, 'Normalization');
  });

  it('updates and deletes an existing note with canonical subject enforcement', async () => {
    const noteId = generateObjectId();
    db.seed('notes', [{ _id: noteId, title: 'Old', subject: 'DBMS', content: 'Old body' }]);

    const updateRes = await server.request('PUT', `/api/notes/${noteId}`, {
      title: 'TCP vs UDP',
      subject: 'computer networks',
      content: 'Transport protocols'
    });
    assert.equal(updateRes.status, 200);
    assert.equal(updateRes.data.subject, 'Computer Networks');
    assert.equal(updateRes.data.title, 'TCP vs UDP');

    const deleteRes = await server.request('DELETE', `/api/notes/${noteId}`);
    assert.equal(deleteRes.status, 200);
    assert.equal(deleteRes.data.message, 'Note deleted successfully.');
    assert.equal(db.getCollection('notes').length, 0);
  });

  it('returns 400 for invalid inputs/malformed JSON and 404 for missing notes', async () => {
    const badJson = await server.request('POST', '/api/notes', undefined, '{invalid-json');
    assert.equal(badJson.status, 400);

    const missingTitle = await server.request('POST', '/api/notes', {
      title: ' ',
      subject: 'DBMS',
      content: 'Text'
    });
    assert.equal(missingTitle.status, 400);

    const unknownSubject = await server.request('POST', '/api/notes', {
      title: 'Valid',
      subject: 'Physics',
      content: 'Text'
    });
    assert.equal(unknownSubject.status, 400);

    const invalidId = await server.request('GET', '/api/notes/bad-id');
    assert.equal(invalidId.status, 400);

    const missingId = generateObjectId();
    assert.equal((await server.request('GET', `/api/notes/${missingId}`)).status, 404);
    assert.equal(
      (
        await server.request('PUT', `/api/notes/${missingId}`, {
          title: 'T',
          subject: 'DBMS',
          content: 'C'
        })
      ).status,
      404
    );
    assert.equal((await server.request('DELETE', `/api/notes/${missingId}`)).status, 404);
  });
});
