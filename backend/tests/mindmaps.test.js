const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');

const { createMockDb } = require('./helpers/mockDb');
const { startTestServer } = require('./helpers/testServer');

describe('Mind Maps API', () => {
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
    db.seed('subjects', [{ name: 'Computer Networks', normalizedName: 'computer networks' }]);
  });

  it('creates, updates (upsert), retrieves, and deletes a mind map using canonical subject name', async () => {
    const createRes = await server.request('PUT', '/api/mindmaps/computer%20networks', {
      centralTopic: '  Networking  ',
      topics: [{ title: ' Transport ', subtopics: [' TCP ', ' UDP '] }]
    });

    assert.equal(createRes.status, 200);
    assert.equal(createRes.data.subject, 'Computer Networks');
    assert.equal(createRes.data.centralTopic, 'Networking');
    assert.deepEqual(createRes.data.topics, [{ title: 'Transport', subtopics: ['TCP', 'UDP'] }]);

    const updateRes = await server.request('PUT', '/api/mindmaps/COMPUTER%20NETWORKS', {
      centralTopic: 'Computer Networks',
      topics: [{ title: 'Application Layer', subtopics: ['HTTP', 'DNS'] }]
    });
    assert.equal(updateRes.status, 200);
    assert.equal(db.getCollection('mindmaps').length, 1);

    const allRes = await server.request('GET', '/api/mindmaps');
    assert.equal(allRes.status, 200);
    assert.equal(allRes.data.length, 1);

    const oneRes = await server.request('GET', '/api/mindmaps/computer%20networks');
    assert.equal(oneRes.status, 200);
    assert.equal(oneRes.data.subject, 'Computer Networks');
    assert.equal(oneRes.data.topics[0].title, 'Application Layer');

    const delRes = await server.request('DELETE', '/api/mindmaps/computer%20networks');
    assert.equal(delRes.status, 200);
    assert.equal(delRes.data.message, 'Mind map deleted successfully.');
    assert.equal(db.getCollection('mindmaps').length, 0);
  });

  it('validates subject existence, topics structure, and handles missing mind maps', async () => {
    const badSubject = await server.request('GET', '/api/mindmaps/UnknownSubject');
    assert.equal(badSubject.status, 400);

    const notFound = await server.request('GET', '/api/mindmaps/Computer%20Networks');
    assert.equal(notFound.status, 404);

    const delNotFound = await server.request('DELETE', '/api/mindmaps/Computer%20Networks');
    assert.equal(delNotFound.status, 404);

    const emptyCentral = await server.request('PUT', '/api/mindmaps/Computer%20Networks', {
      centralTopic: '  ',
      topics: []
    });
    assert.equal(emptyCentral.status, 400);

    const invalidTopic = await server.request('PUT', '/api/mindmaps/Computer%20Networks', {
      centralTopic: 'CN',
      topics: [{ title: 'Valid', subtopics: [''] }]
    });
    assert.equal(invalidTopic.status, 400);
  });
});
