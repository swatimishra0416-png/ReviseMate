const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');

const { createMockDb, generateObjectId } = require('./helpers/mockDb');
const { startTestServer } = require('./helpers/testServer');

describe('Quiz Questions & Quiz Attempts API', () => {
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

  it('creates quiz questions, hides answers on list fetch, reveals answers on /:id/answer, and deletes questions', async () => {
    const createRes = await server.request('POST', '/api/quiz/questions', {
      subject: ' dbms ',
      question: 'What is a primary key?',
      options: ['Unique row ID', 'Duplicate key', 'Temp table', 'Index file'],
      correctAnswer: 'Unique row ID',
      explanation: 'A primary key uniquely identifies each row.'
    });

    assert.equal(createRes.status, 201);
    assert.equal(createRes.data.question.subject, 'DBMS');
    const qId = createRes.data.question._id;

    const listRes = await server.request('GET', '/api/quiz/questions?subject=dbms');
    assert.equal(listRes.status, 200);
    assert.equal(listRes.data.length, 1);
    assert.equal(listRes.data[0].correctAnswer, undefined);
    assert.equal(listRes.data[0].explanation, undefined);

    const answerRes = await server.request('GET', `/api/quiz/questions/${qId}/answer`);
    assert.equal(answerRes.status, 200);
    assert.equal(answerRes.data.correctAnswer, 'Unique row ID');
    assert.equal(answerRes.data.explanation, 'A primary key uniquely identifies each row.');

    const delRes = await server.request('DELETE', `/api/quiz/questions/${qId}`);
    assert.equal(delRes.status, 200);
    assert.equal(db.getCollection('quizquestions').length, 0);
  });

  it('validates quiz question payloads, query filters, and missing/invalid IDs', async () => {
    const badFilter = await server.request('GET', '/api/quiz/questions?subject=Biology');
    assert.equal(badFilter.status, 400);

    const badOptions = await server.request('POST', '/api/quiz/questions', {
      subject: 'DBMS',
      question: 'Q?',
      options: ['A', 'B'],
      correctAnswer: 'A',
      explanation: 'E'
    });
    assert.equal(badOptions.status, 400);

    const mismatchedAnswer = await server.request('POST', '/api/quiz/questions', {
      subject: 'DBMS',
      question: 'Q?',
      options: ['A', 'B', 'C', 'D'],
      correctAnswer: 'Z',
      explanation: 'E'
    });
    assert.equal(mismatchedAnswer.status, 400);

    assert.equal((await server.request('GET', '/api/quiz/questions/bad-id/answer')).status, 400);
    assert.equal(
      (await server.request('GET', `/api/quiz/questions/${generateObjectId()}/answer`)).status,
      404
    );
    assert.equal((await server.request('DELETE', '/api/quiz/questions/bad-id')).status, 400);
    assert.equal(
      (await server.request('DELETE', `/api/quiz/questions/${generateObjectId()}`)).status,
      404
    );
  });

  it('saves and retrieves quiz attempts with subject filtering and integer validation', async () => {
    const save1 = await server.request('POST', '/api/quiz/attempts', {
      subject: ' dbms ',
      score: 4,
      totalQuestions: 5
    });
    assert.equal(save1.status, 201);
    assert.equal(save1.data.attempt.subject, 'DBMS');

    const save2 = await server.request('POST', '/api/quiz/attempts', {
      subject: 'operating systems',
      score: 3,
      totalQuestions: 3
    });
    assert.equal(save2.status, 201);

    const allRes = await server.request('GET', '/api/quiz/attempts');
    assert.equal(allRes.status, 200);
    assert.equal(allRes.data.length, 2);

    const filteredRes = await server.request('GET', '/api/quiz/attempts?subject=dbms');
    assert.equal(filteredRes.status, 200);
    assert.equal(filteredRes.data.length, 1);
    assert.equal(filteredRes.data[0].subject, 'DBMS');

    const badScore = await server.request('POST', '/api/quiz/attempts', {
      subject: 'DBMS',
      score: 6,
      totalQuestions: 5
    });
    assert.equal(badScore.status, 400);

    const badFilter = await server.request('GET', '/api/quiz/attempts?subject=Unknown');
    assert.equal(badFilter.status, 400);
  });
});
