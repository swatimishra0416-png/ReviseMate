
require('dotenv').config();

const dns = require('node:dns');

// Preserve local DNS fallback (8.8.8.8) by default while allowing environments
// such as Docker or custom networks to override or use system DNS ("system").
const dnsServersEnv = process.env.DNS_SERVERS;
if (dnsServersEnv === undefined) {
  dns.setServers(['8.8.8.8']);
} else if (
  dnsServersEnv.trim() &&
  dnsServersEnv.trim().toLowerCase() !== 'system'
) {
  dns.setServers(
    dnsServersEnv
      .split(',')
      .map((server) => server.trim())
      .filter(Boolean)
  );
}

const express = require('express');
const cors = require('cors');
const mongoose = require('mongoose');

const Note = require('./models/Note');
const Flashcard = require('./models/Flashcard');
const MindMap = require('./models/MindMap');
const QuizQuestion = require('./models/QuizQuestion');
const QuizAttempt = require('./models/QuizAttempt');
const Subject = require('./models/Subject');
const GeneratedQuiz = require('./models/GeneratedQuiz');
const { generateQuiz } = require('./services/geminiQuizService');

const app = express();
const PORT = process.env.PORT || 3000;


// Hide Express technology details from response headers
app.disable('x-powered-by');

// Allow requests from configured frontend origins (defaults to local Angular dev server)
const allowedOrigins = (process.env.CORS_ORIGIN || 'http://localhost:4200')
  .split(',')
  .map((origin) => origin.trim())
  .filter(Boolean);

app.use(cors({
  origin: allowedOrigins.length === 1 ? allowedOrigins[0] : allowedOrigins
}));

// Limit incoming JSON request size
app.use(express.json({ limit: '2mb' }));

// Allowed subjects
const allowedSubjects = [
  'Computer Networks',
  'DBMS',
  'Operating Systems',
  'Data Structures'
];

const allowedMindMapSubjects = [
  'Computer Networks',
  'DBMS',
  'Operating Systems',
  'Data Structures'
];

// ==================================================
// SUBJECT LOOKUP & NOTE VALIDATION
// ==================================================

function buildSubjectMatchFilter(subjectName) {
  const escaped = subjectName
    .trim()
    .replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`^\\s*${escaped}\\s*$`, 'i');
}

function createStatusError(statusCode, message) {
  const err = new Error(message);
  err.statusCode = statusCode;
  return err;
}

async function findExistingSubject(subject) {
  if (typeof subject !== 'string' || !subject.trim()) {
    return null;
  }

  return Subject.findOne({
    normalizedName: subject.trim().toLowerCase()
  });
}

async function validateNoteInput(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { error: 'A valid JSON object is required.', existingSubject: null };
  }

  const { title, subject, content } = body;

  if (typeof title !== 'string' || !title.trim()) {
    return { error: 'A non-empty title is required.', existingSubject: null };
  }

  if (title.trim().length > 200) {
    return { error: 'Title cannot exceed 200 characters.', existingSubject: null };
  }

  if (typeof subject !== 'string' || !subject.trim()) {
    return { error: 'Please select a valid subject.', existingSubject: null };
  }

  if (typeof content !== 'string' || !content.trim()) {
    return { error: 'Non-empty study material is required.', existingSubject: null };
  }

  if (content.length > 100000) {
    return {
      error: 'Study material cannot exceed 100,000 characters.',
      existingSubject: null
    };
  }

  const existingSubject = await findExistingSubject(subject);

  if (!existingSubject) {
    return {
      error: 'Please select a subject that exists in ReviseMate.',
      existingSubject: null
    };
  }

  return { error: null, existingSubject };
}

// ==================================================
// HEALTH CHECK
// ==================================================

app.get('/', (req, res) => {
  res.json({
    message: 'ReviseMate backend is running!',
    database: mongoose.connection.readyState === 1
      ? 'connected'
      : 'disconnected'
  });
});

 // ==================================================
 // SUBJECTS API
 // ==================================================

// GET: Fetch all subjects
app.get('/api/subjects', async (req, res) => {
  try {
    const subjects = await Subject.find().sort({ name: 1 });
    res.json(subjects);
  } catch (error) {
    console.error('Fetch subjects error:', error.message);
    res.status(500).json({
      message: 'Failed to fetch subjects.'
    });
  }
});

// POST: Create a subject
app.post('/api/subjects', async (req, res) => {
  const { name } = req.body || {};

  if (
    typeof name !== 'string' ||
    !name.trim() ||
    name.trim().length > 100
  ) {
    return res.status(400).json({
      message: 'Subject name must contain 1–100 characters.'
    });
  }

  try {
    const cleanName = name.trim();

    const subject = await Subject.create({
      name: cleanName,
      normalizedName: cleanName.toLowerCase()
    });

    res.status(201).json(subject);
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({
        message: 'This subject already exists.'
      });
    }

    if (error.name === 'ValidationError') {
      return res.status(400).json({
        message: 'Invalid subject data.'
      });
    }

    console.error('Create subject error:', error.message);
    res.status(500).json({
      message: 'Failed to create subject.'
    });
  }
});


 // PUT: Update a subject
app.put('/api/subjects/:id', async (req, res) => {
  const { id } = req.params;
  const { name } = req.body || {};

  if (!mongoose.isValidObjectId(id)) {
    return res.status(400).json({
      message: 'Invalid subject ID.'
    });
  }

  if (
    typeof name !== 'string' ||
    !name.trim() ||
    name.trim().length > 100
  ) {
    return res.status(400).json({
      message: 'Subject name must contain 1–100 characters.'
    });
  }

  const session = await mongoose.startSession();

  try {
    const cleanName = name.trim();
    const cleanNormalizedName = cleanName.toLowerCase();
    let updatedSubject = null;

    await session.withTransaction(async () => {
      const existingSubject = await Subject.findById(id).session(session);

      if (!existingSubject) {
        throw createStatusError(404, 'Subject not found.');
      }

      const duplicateSubject = await Subject.findOne({
        normalizedName: cleanNormalizedName,
        _id: { $ne: id }
      }).session(session);

      if (duplicateSubject) {
        throw createStatusError(409, 'This subject already exists.');
      }

      const previousName = existingSubject.name;
      const previousNormalizedName = existingSubject.normalizedName;
      const previousMatch = buildSubjectMatchFilter(previousName);

      // Detect duplicate or conflicting MindMaps before updating any collection
      const matchingMindMapsCount = await MindMap.countDocuments({
        subject: previousMatch
      }).session(session);

      if (matchingMindMapsCount > 1) {
        throw createStatusError(
          409,
          'Cannot rename subject because multiple mind maps exist with different casing or spacing for this subject.'
        );
      }

      if (previousNormalizedName !== cleanNormalizedName) {
        const targetMatch = buildSubjectMatchFilter(cleanName);
        const conflictingMindMap = await MindMap.findOne({
          subject: targetMatch
        }).session(session);

        if (conflictingMindMap) {
          throw createStatusError(
            409,
            'Cannot rename subject because a mind map already exists for the target subject name.'
          );
        }
      }

      updatedSubject = await Subject.findByIdAndUpdate(
        id,
        {
          name: cleanName,
          normalizedName: cleanNormalizedName
        },
        {
          new: true,
          runValidators: true,
          session
        }
      );

      if (!updatedSubject) {
        throw createStatusError(404, 'Subject not found.');
      }

      // If the canonical name changed, update all matching records (including legacy casing/whitespace).
      // If the canonical name stayed the same, safely normalize only mismatched legacy records.
      const cascadeQuery =
        previousName !== updatedSubject.name
          ? { subject: previousMatch }
          : { subject: { $regex: previousMatch, $ne: updatedSubject.name } };

      const subjectModels = [
        Note,
        Flashcard,
        MindMap,
        QuizQuestion,
        QuizAttempt,
        GeneratedQuiz
      ];

      // Run updates sequentially within the single MongoDB transaction session
      for (const Model of subjectModels) {
        try {
          await Model.updateMany(
            cascadeQuery,
            { $set: { subject: updatedSubject.name } },
            { session }
          );
        } catch (modelError) {
          if (Model === MindMap && modelError.code === 11000) {
            throw createStatusError(
              409,
              'Cannot rename subject because a mind map already exists for the target subject name.'
            );
          }
          throw modelError;
        }
      }
    });

    res.json(updatedSubject);
  } catch (error) {
    if (error.statusCode) {
      return res.status(error.statusCode).json({
        message: error.message
      });
    }

    if (error.code === 11000) {
      return res.status(409).json({
        message: 'This subject already exists.'
      });
    }

    if (error.name === 'ValidationError') {
      return res.status(400).json({
        message: 'Invalid subject data.'
      });
    }

    console.error('Update subject error:', error.message);
    res.status(500).json({
      message: 'Failed to update subject.'
    });
  } finally {
    await session.endSession();
  }
});

// DELETE: Delete a subject
app.delete('/api/subjects/:id', async (req, res) => {
  const { id } = req.params;

  if (!mongoose.isValidObjectId(id)) {
    return res.status(400).json({
      message: 'Invalid subject ID.'
    });
  }

  try {
    const subject = await Subject.findByIdAndDelete(id);

    if (!subject) {
      return res.status(404).json({
        message: 'Subject not found.'
      });
    }

    res.json({
      message: 'Subject deleted successfully.'
    });
  } catch (error) {
    console.error('Delete subject error:', error.message);
    res.status(500).json({
      message: 'Failed to delete subject.'
    });
  }
});

// ==================================================
// NOTES API
// ==================================================

// GET: Fetch all notes
app.get('/api/notes', async (req, res) => {
  try {
    const notes = await Note.find().sort({ updatedAt: -1 });
    res.json(notes);
  } catch (error) {
    console.error('Fetch notes error:', error.message);
    res.status(500).json({
      message: 'Failed to fetch notes.'
    });
  }
});

// GET: Fetch one note
app.get('/api/notes/:id', async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({
        message: 'Invalid note ID.'
      });
    }

    const note = await Note.findById(req.params.id);

    if (!note) {
      return res.status(404).json({
        message: 'Note not found.'
      });
    }

    res.json(note);
  } catch (error) {
    console.error('Fetch note error:', error.message);
    res.status(500).json({
      message: 'Failed to fetch note.'
    });
  }
});

// POST: Create a note
app.post('/api/notes', async (req, res) => {
  const { error: validationError, existingSubject } = await validateNoteInput(req.body);

  if (validationError) {
    return res.status(400).json({
      message: validationError
    });
  }

  try {
    const { title, content } = req.body;

    const note = await Note.create({
      title: title.trim(),
      subject: existingSubject.name,
      content: content.trim()
    });

    res.status(201).json(note);
  } catch (error) {
    if (error.name === 'ValidationError') {
      return res.status(400).json({
        message: 'The note contains invalid data.'
      });
    }

    console.error('Create note error:', error.message);
    res.status(500).json({
      message: 'Failed to create note.'
    });
  }
});

// PUT: Update a note
app.put('/api/notes/:id', async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) {
    return res.status(400).json({
      message: 'Invalid note ID.'
    });
  }

  const { error: validationError, existingSubject } = await validateNoteInput(req.body);
  if (validationError) {
    return res.status(400).json({
      message: validationError
    });
  }

  try {
    const { title, content } = req.body;

    const note = await Note.findByIdAndUpdate(
      req.params.id,
      {
        title: title.trim(),
        subject: existingSubject.name,
        content: content.trim()
      },
      {
        new: true,
        runValidators: true
      }
    );

    if (!note) {
      return res.status(404).json({
        message: 'Note not found.'
      });
    }

    res.json(note);
  } catch (error) {
    if (error.name === 'ValidationError') {
      return res.status(400).json({
        message: 'The note contains invalid data.'
      });
    }

    console.error('Update note error:', error.message);
    res.status(500).json({
      message: 'Failed to update note.'
    });
  }
});

// DELETE: Delete a note
app.delete('/api/notes/:id', async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) {
    return res.status(400).json({
      message: 'Invalid note ID.'
    });
  }

  try {
    const note = await Note.findByIdAndDelete(req.params.id);

    if (!note) {
      return res.status(404).json({
        message: 'Note not found.'
      });
    }

    res.json({
      message: 'Note deleted successfully.'
    });
  } catch (error) {
    console.error('Delete note error:', error.message);
    res.status(500).json({
      message: 'Failed to delete note.'
    });
  }
});

// ==================================================
// FLASHCARDS API
// ==================================================

// GET: Fetch all flashcards, newest first
app.get('/api/flashcards', async (req, res) => {
  try {
    const flashcards = await Flashcard.find().sort({ updatedAt: -1 });
    res.json(flashcards);
  } catch (error) {
    console.error('Fetch flashcards error:', error.message);
    res.status(500).json({
      message: 'Failed to fetch flashcards.'
    });
  }
});

// POST: Create a flashcard
app.post('/api/flashcards', async (req, res) => {
  try {
    const { question, answer, subject } = req.body || {};
    const existingSubject = await findExistingSubject(subject);

    if (
      typeof question !== 'string' ||
      !question.trim() ||
      question.trim().length > 1000 ||
      typeof answer !== 'string' ||
      !answer.trim() ||
      answer.trim().length > 5000 ||
      !existingSubject
    ) {
      return res.status(400).json({
        message: 'Enter a valid question, answer, and existing subject.'
      });
    }


    const flashcard = await Flashcard.create({
      question: question.trim(),
      answer: answer.trim(),
      subject: existingSubject.name
    });

    res.status(201).json(flashcard);
  } catch (error) {
    console.error('Create flashcard error:', error.message);
    res.status(500).json({
      message: 'Failed to create flashcard.'
    });
  }
});

// PUT: Update a flashcard
app.put('/api/flashcards/:id', async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({
        message: 'Invalid flashcard ID.'
      });
    }

    const { question, answer, subject } = req.body || {};
    const existingSubject = await findExistingSubject(subject);

    if (
      typeof question !== 'string' ||
      !question.trim() ||
      question.trim().length > 1000 ||
      typeof answer !== 'string' ||
      !answer.trim() ||
      answer.trim().length > 5000 ||
      !existingSubject
    ) {
      return res.status(400).json({
        message: 'Enter a valid question, answer, and existing subject.'
      });
    }


    const flashcard = await Flashcard.findByIdAndUpdate(
      req.params.id,
      {
        question: question.trim(),
        answer: answer.trim(),
        subject: existingSubject.name
      },
      {
        new: true,
        runValidators: true
      }
    );

    if (!flashcard) {
      return res.status(404).json({
        message: 'Flashcard not found.'
      });
    }

    res.json(flashcard);
  } catch (error) {
    console.error('Update flashcard error:', error.message);
    res.status(500).json({
      message: 'Failed to update flashcard.'
    });
  }
});

// PATCH: Update flashcard status
app.patch('/api/flashcards/:id/status', async (req, res) => {
  try {
    const { id } = req.params;
    const { status } = req.body || {};

    if (!mongoose.isValidObjectId(id)) {
      return res.status(400).json({
        message: 'Invalid flashcard ID.'
      });
    }

    if (!['needs-revision', 'known'].includes(status)) {
      return res.status(400).json({
        message: 'Status must be needs-revision or known.'
      });
    }

    const flashcard = await Flashcard.findByIdAndUpdate(
      id,
      { status },
      {
        new: true,
        runValidators: true
      }
    );

    if (!flashcard) {
      return res.status(404).json({
        message: 'Flashcard not found.'
      });
    }

    res.json(flashcard);
  } catch (error) {
    console.error('Error updating flashcard status:', error.message);
    res.status(500).json({
      message: 'Could not update flashcard status.'
    });
  }
});

// DELETE: Delete a flashcard
app.delete('/api/flashcards/:id', async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({
        message: 'Invalid flashcard ID.'
      });
    }

    const flashcard = await Flashcard.findByIdAndDelete(req.params.id);

    if (!flashcard) {
      return res.status(404).json({
        message: 'Flashcard not found.'
      });
    }

    res.json({
      message: 'Flashcard deleted successfully.'
    });
  } catch (error) {
    console.error('Delete flashcard error:', error.message);
    res.status(500).json({
      message: 'Failed to delete flashcard.'
    });
  }
});

// ==================================================
// MIND MAPS API
// ==================================================

// GET: Fetch all saved mind maps
app.get('/api/mindmaps', async (req, res) => {
  try {
    const mindMaps = await MindMap.find().sort({ subject: 1 });
    res.json(mindMaps);
  } catch (error) {
    console.error('Error fetching mind maps:', error.message);
    res.status(500).json({
      message: 'Could not fetch mind maps.'
    });
  }
});

// GET: Fetch a mind map for one subject
app.get('/api/mindmaps/:subject', async (req, res) => {
  try {
    const existingSubject = await findExistingSubject(req.params.subject);

    if (!existingSubject) {
      return res.status(400).json({
        message: 'Invalid subject. Please select an existing subject.'
      });
    }

    const mindMap = await MindMap.findOne({ subject: existingSubject.name });

    if (!mindMap) {
      return res.status(404).json({
        message: 'Mind map not found for this subject.'
      });
    }

    res.json(mindMap);
  } catch (error) {
    console.error('Error fetching subject mind map:', error.message);
    res.status(500).json({
      message: 'Could not fetch the mind map.'
    });
  }
});

// PUT: Create or save a mind map for a subject
app.put('/api/mindmaps/:subject', async (req, res) => {
  try {
    const body = req.body || {};
    const { centralTopic, topics } = body;
    const existingSubject = await findExistingSubject(req.params.subject);

    if (!existingSubject) {
      return res.status(400).json({
        message: 'Invalid subject. Please select an existing subject.'
      });
    }


    if (
      typeof centralTopic !== 'string' ||
      !centralTopic.trim() ||
      centralTopic.trim().length > 150
    ) {
      return res.status(400).json({
        message: 'A valid central topic is required.'
      });
    }

    if (!Array.isArray(topics) || topics.length > 100) {
      return res.status(400).json({
        message: 'Topics must be an array containing at most 100 topics.'
      });
    }

    for (const topic of topics) {
      if (
        !topic ||
        typeof topic.title !== 'string' ||
        !topic.title.trim() ||
        topic.title.trim().length > 100 ||
        !Array.isArray(topic.subtopics) ||
        topic.subtopics.length > 100
      ) {
        return res.status(400).json({
          message: 'Each topic must have a valid title and subtopics array.'
        });
      }

      if (
        topic.subtopics.some(
          subtopic =>
            typeof subtopic !== 'string' ||
            !subtopic.trim() ||
            subtopic.trim().length > 150
        )
      ) {
        return res.status(400).json({
          message: 'Each subtopic must be a non-empty string of at most 150 characters.'
        });
      }
    }

    const cleanTopics = topics.map(topic => ({
      title: topic.title.trim(),
      subtopics: topic.subtopics.map(subtopic => subtopic.trim())
    }));

    const mindMap = await MindMap.findOneAndUpdate(
      { subject: existingSubject.name },
      {
        $set: {
          subject: existingSubject.name,
          centralTopic: centralTopic.trim(),
          topics: cleanTopics
        }
      },
      {
        returnDocument: 'after',
        upsert: true,
        runValidators: true,
        setDefaultsOnInsert: true
      }
    );

    res.json(mindMap);
  } catch (error) {
    console.error('Error saving mind map:', error.message);
    res.status(500).json({
      message: 'Could not save the mind map.'
    });
  }
});

// DELETE: Delete a saved mind map for a subject
app.delete('/api/mindmaps/:subject', async (req, res) => {
  try {
    const existingSubject = await findExistingSubject(req.params.subject);

    if (!existingSubject) {
      return res.status(400).json({
        message: 'Invalid subject. Please select an existing subject.'
      });
    }

    const mindMap = await MindMap.findOneAndDelete({
      subject: existingSubject.name
    });

    if (!mindMap) {
      return res.status(404).json({
        message: 'Mind map not found.'
      });
    }

    res.json({
      message: 'Mind map deleted successfully.'
    });
  } catch (error) {
    console.error('Error deleting mind map:', error.message);
    res.status(500).json({
      message: 'Could not delete the mind map.'
    });
  }
});

// ==================================================
// ERROR-HANDLING MIDDLEWARE
// Keep this AFTER all API routes
// ==================================================

/* ==================================================
   QUIZ ATTEMPTS API
================================================== */

// POST: Save a completed quiz attempt
app.post('/api/quiz/attempts', async (req, res) => {
  try {
    const { subject, score, totalQuestions } = req.body || {};

    const existingSubject = await Subject.findOne({
      normalizedName:
        typeof subject === 'string'
          ? subject.trim().toLowerCase()
          : ''
    });

    if (!existingSubject) {
      return res.status(400).json({
        message: 'Please select an existing subject.'
      });
    }

    if (
      !Number.isInteger(score) ||
      !Number.isInteger(totalQuestions) ||
      totalQuestions < 1 ||
      score < 0 ||
      score > totalQuestions
    ) {
      return res.status(400).json({
        message: 'Score and total questions must be valid integers.'
      });
    }

    const attempt = await QuizAttempt.create({
  subject: existingSubject.name,
  score,
  totalQuestions,
  completedAt: new Date()
});

    return res.status(201).json({
      message: 'Quiz attempt saved successfully.',
      attempt
    });
  } catch (error) {
    console.error('Save quiz attempt error:', error.message);

    return res.status(500).json({
      message: 'Could not save quiz attempt.'
    });
  }
});

// GET: Retrieve quiz attempt history
app.get('/api/quiz/attempts', async (req, res) => {
  try {
    const { subject } = req.query;
    const filter = {};

    
    if (subject) {
      const existingSubject = await Subject.findOne({
        normalizedName: subject.trim().toLowerCase()
      });

      if (!existingSubject) {
        return res.status(400).json({
          message: 'Invalid subject. Please select an existing subject.'
        });
      }

      filter.subject = existingSubject.name;
    }


    const attempts = await QuizAttempt.find(filter)
      .sort({ completedAt: -1 })
      .limit(100);

    return res.json(attempts);
  } catch (error) {
    console.error('Fetch quiz attempts error:', error.message);

    return res.status(500).json({
      message: 'Could not fetch quiz attempts.'
    });
  }
});


/* ==================================================
   QUIZ QUESTIONS API
================================================== */

// GET: Fetch quiz questions, optionally filtered by subject
app.get('/api/quiz/questions', async (req, res) => {
  try {
    const { subject } = req.query;

    const filter = {};

    
    if (subject) {
      const existingSubject = await Subject.findOne({
        normalizedName: subject.trim().toLowerCase()
      });

      if (!existingSubject) {
        return res.status(400).json({
          message: 'Invalid subject. Please select an existing subject.'
        });
      }

      filter.subject = existingSubject.name;
    }


    const questions = await QuizQuestion.find(filter)
      .select('-correctAnswer -explanation')
      .sort({ createdAt: 1 });

    res.json(questions);
  } catch (error) {
    console.error('Fetch quiz questions error:', error.message);

    res.status(500).json({
      message: 'Could not fetch quiz questions.'
    });
  }
});

// GET: Fetch the answer and explanation for a question
app.get('/api/quiz/questions/:id/answer', async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({
        message: 'Invalid question ID.'
      });
    }

    const question = await QuizQuestion.findById(req.params.id)
      .select('correctAnswer explanation');

    if (!question) {
      return res.status(404).json({
        message: 'Question not found.'
      });
    }

    res.json({
      correctAnswer: question.correctAnswer,
      explanation: question.explanation
    });
  } catch (error) {
    console.error('Fetch quiz answer error:', error.message);

    res.status(500).json({
      message: 'Could not fetch the answer.'
    });
  }
});

// POST: Create a quiz question
app.post('/api/quiz/questions', async (req, res) => {
  try {
    const {
      subject,
      question,
      options,
      correctAnswer,
      explanation
    } = req.body || {};

    
    const existingSubject = await Subject.findOne({
      normalizedName:
        typeof subject === 'string'
          ? subject.trim().toLowerCase()
          : ''
    });

    if (!existingSubject) {
      return res.status(400).json({
        message: 'Please select an existing subject.'
      });
    }


    if (
      typeof question !== 'string' ||
      !question.trim() ||
      question.trim().length > 1000
    ) {
      return res.status(400).json({
        message: 'Enter a valid question.'
      });
    }

    if (
      !Array.isArray(options) ||
      options.length !== 4 ||
      !options.every(
        option =>
          typeof option === 'string' &&
          option.trim().length > 0
      )
    ) {
      return res.status(400).json({
        message: 'Provide exactly four non-empty options.'
      });
    }

    if (
      typeof correctAnswer !== 'string' ||
      !options.some(
        option => option.trim() === correctAnswer.trim()
      )
    ) {
      return res.status(400).json({
        message: 'The correct answer must match one of the options.'
      });
    }

    if (
      typeof explanation !== 'string' ||
      !explanation.trim() ||
      explanation.trim().length > 2000
    ) {
      return res.status(400).json({
        message: 'Enter a valid explanation.'
      });
    }

    const newQuestion = await QuizQuestion.create({
  subject: existingSubject.name,
  question: question.trim(),
  options: options.map(option => option.trim()),
  correctAnswer: correctAnswer.trim(),
  explanation: explanation.trim()
});

    res.status(201).json({
      message: 'Quiz question created successfully.',
      question: {
        _id: newQuestion._id,
        subject: newQuestion.subject,
        question: newQuestion.question,
        options: newQuestion.options,
        correctAnswer: newQuestion.correctAnswer,
        explanation: newQuestion.explanation
      }
    });
  } catch (error) {
    console.error('Create quiz question error:', error.message);

    if (error.name === 'ValidationError') {
      return res.status(400).json({
        message: error.message
      });
    }

    res.status(500).json({
      message: 'Could not create the quiz question.'
    });
  }
});

// DELETE: Delete a quiz question
app.delete('/api/quiz/questions/:id', async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({
        message: 'Invalid question ID.'
      });
    }

    const question = await QuizQuestion.findByIdAndDelete(
      req.params.id
    );

    if (!question) {
      return res.status(404).json({
        message: 'Question not found.'
      });
    }

    res.json({
      message: 'Quiz question deleted successfully.'
    });
  } catch (error) {
    console.error('Delete quiz question error:', error.message);

    res.status(500).json({
      message: 'Could not delete the quiz question.'
    });
  }
});

/* ==================================================
   AI-GENERATED QUIZZES API
================================================== */

// POST: Generate and save a quiz from study material
app.post('/api/ai-quizzes/generate', async (req, res) => {
  try {
    const {
      title,
      subject,
      sourceType,
      sourceName,
      sourceText,
      questionCount = 5
    } = req.body || {};

    // Validate the title
    if (
      typeof title !== 'string' ||
      !title.trim() ||
      title.trim().length > 200
    ) {
      return res.status(400).json({
        message: 'Enter a title containing 1–200 characters.'
      });
    }

    // Validate the subject against MongoDB
    if (typeof subject !== 'string' || !subject.trim()) {
      return res.status(400).json({
        message: 'Please select a subject.'
      });
    }

    const existingSubject = await Subject.findOne({
      normalizedName: subject.trim().toLowerCase()
    });

    if (!existingSubject) {
      return res.status(400).json({
        message: 'Please select an existing subject.'
      });
    }

    // Validate the source type
    const allowedSourceTypes = [
      'note',
      'text',
      'pdf',
      'docx',
      'webpage',
      'youtube'
    ];

    if (!allowedSourceTypes.includes(sourceType)) {
      return res.status(400).json({
        message: 'Select a supported source type.'
      });
    }

    // Validate source text
    if (
      typeof sourceText !== 'string' ||
      !sourceText.trim()
    ) {
      return res.status(400).json({
        message: 'Please provide study material to generate a quiz.'
      });
    }

    // Generate questions with Gemini
    const result = await generateQuiz(sourceText, questionCount);

    // Save the generated quiz in MongoDB
    const savedQuiz = await GeneratedQuiz.create({
      title: title.trim(),
      subject: existingSubject.name,
      sourceType,
      sourceName:
        typeof sourceName === 'string'
          ? sourceName.trim().slice(0, 500)
          : '',
      questions: result.questions
    });

    // Do not send correct answers or explanations before the quiz is taken
    const safeQuiz = {
      _id: savedQuiz._id,
      title: savedQuiz.title,
      subject: savedQuiz.subject,
      sourceType: savedQuiz.sourceType,
      sourceName: savedQuiz.sourceName,
      questions: savedQuiz.questions.map(question => ({
        _id: question._id,
        question: question.question,
        options: question.options
      })),
      createdAt: savedQuiz.createdAt
    };

    return res.status(201).json({
      message: 'AI quiz generated and saved successfully.',
      quiz: safeQuiz
    });
  } catch (error) {
    console.error('AI quiz generation error:', error.message);

    if (
      error.message.includes('GEMINI_API_KEY is missing')
    ) {
      return res.status(500).json({
        message: 'Gemini API key is not configured on the backend.'
      });
    }

    if (
      error.message.includes('Question count') ||
      error.message.includes('study material') ||
      error.message.includes('requested number of questions') ||
      error.message.includes('invalid question') ||
      error.message.includes('correct answer does not match') ||
      error.message.includes('invalid JSON response') ||
      error.message.includes('empty response')
    ) {
      return res.status(400).json({
        message: error.message
      });
    }

    return res.status(500).json({
      message: 'Could not generate the AI quiz. Please try again.'
    });
  }
});


app.use((error, req, res, next) => {
  if (error.type === 'entity.parse.failed') {
    return res.status(400).json({
      message: 'Invalid JSON in request body.'
    });
  }

  if (error.type === 'entity.too.large') {
    return res.status(413).json({
      message: 'Request body is too large.'
    });
  }

  console.error('Request error:', error.message);

  res.status(500).json({
    message: 'An unexpected server error occurred.'
  });
});

// ==================================================
// START SERVER AFTER ALL ROUTES ARE REGISTERED
// ==================================================

async function startServer() {
  try {
    if (!process.env.MONGODB_URI) {
      throw new Error('MONGODB_URI is missing from the .env file.');
    }

    await mongoose.connect(process.env.MONGODB_URI);

    console.log('MongoDB connected successfully!');

    app.listen(PORT, () => {
      console.log(
        `ReviseMate backend running at http://localhost:${PORT}`
      );
    });
  } catch (error) {
    console.error('Backend startup failed:', error.message);
    process.exit(1);
  }
}

if (require.main === module) {
  startServer();
}

module.exports = app;
