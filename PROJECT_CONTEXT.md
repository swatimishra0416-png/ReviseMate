
# ReviseMate - Project Context

## 1. Project Overview

ReviseMate is an AI-powered personalized revision platform
designed for students.

The main goal is to help students overcome procrastination
and prepare for examinations more effectively.

Students should be able to provide their own study material.
The application should then automatically generate:

- Revision notes
- Mind maps
- Flashcards
- Multiple-choice quizzes

The application must not depend on hardcoded questions,
flashcards, or predefined study content in its final version.

All generated resources should be based on the material
provided by the student.

## 2. Technology Stack

### Frontend
- Angular
- TypeScript
- HTML
- CSS

### Backend
- Node.js
- Express.js
- REST APIs

### Database
- MongoDB Atlas
- Mongoose

### Additional Tools To Integrate
- AI API using a suitable Gemini model or another
  appropriate AI provider
- Postman for API testing
- Swagger UI / OpenAPI for API documentation
- Docker and Docker Compose for containerization
- Git and GitHub for version control

## 3. Existing Project Structure

ReviseMate/
  frontend/
    src/
      app/
        dashboard/
        subjects/
        notes/
        mind-map/
        flashcards/
        revision/
        quiz/
        services/

  backend/
    models/
      Note.js
      Flashcard.js
      MindMap.js
      QuizQuestion.js
      QuizAttempt.js
    server.js
    seedQuiz.js
    package.json

The exact repository structure should be inspected before
making changes. Do not assume this outline is exhaustive.

## 4. Existing Features

The Angular application already contains:

- Dashboard
- Subject selection
- Notes
- Mind maps
- Flashcards
- Revision section
- Quiz section

The Express backend already contains APIs for:

- Notes
- Flashcards
- Mind maps
- Quiz questions
- Quiz attempts

MongoDB Atlas is connected.

## 5. Existing Quiz Functionality

The quiz currently supports:

- Subject-based questions
- Four options per question
- Answer selection
- Correct and incorrect answer feedback
- Explanations
- Score calculation
- Final results
- Restart quiz

There are currently 12 sample quiz questions in MongoDB,
three per subject:

- Computer Networks
- DBMS
- Operating Systems
- Data Structures

Quiz attempts can be saved in MongoDB with:
- Subject
- Score
- Total questions
- Completion date

Important: The quiz questions are currently sample data.
The final application must generate questions dynamically
from student-provided study material.

## 6. Main Product Requirements

### A. Student Study Material

Students should be able to:

- Paste their study material.
- Upload supported documents.
- View and edit their material.
- Save and delete material.
- Organize material by subject.

### B. AI Notes Generation

Generate concise and structured revision notes
from the supplied study material.

### C. AI Flashcard Generation

Generate flashcards containing:
- Question
- Answer
- Optional difficulty level

Students should be able to review and edit them.

### D. AI Quiz Generation

Generate MCQs dynamically from the study material.

Each question should contain:
- Question
- Four options
- Correct answer
- Explanation

Students should be able to take quizzes and save attempts.

### E. AI Mind Map Generation

Generate structured topics and subtopics
from the supplied study material.

Allow students to view and edit the resulting mind maps.

### F. Progress Tracking

Display:
- Quiz history
- Subject-wise performance
- Revision progress
- Previously generated resources

## 7. Development Requirements

The project must include:

1. Clean Angular frontend architecture.
2. REST API backend using Express.
3. MongoDB persistence.
4. AI integration for dynamic content generation.
5. Input validation and error handling.
6. Postman API testing.
7. Swagger/OpenAPI documentation.
8. Dockerfiles for frontend and backend.
9. Docker Compose configuration.
10. Deployment-ready configuration.
11. GitHub README and setup instructions.

## 8. Development Priorities

Follow this order:

Phase 1: Inspect and understand the existing application.

Phase 2: Implement student study material input and uploads.

Phase 3: Integrate AI content generation.

Phase 4: Generate notes, flashcards, quizzes and mind maps.

Phase 5: Persist generated resources in MongoDB.

Phase 6: Implement revision history and performance tracking.

Phase 7: Test APIs using Postman.

Phase 8: Document APIs using Swagger/OpenAPI.

Phase 9: Containerize using Docker and Docker Compose.

Phase 10: Test, document and deploy the application.

## 9. Important Constraints

- Do not replace the existing application with a new project.
- Do not delete working features.
- Do not introduce hardcoded content as the final solution.
- Do not expose MongoDB credentials or API keys.
- Keep secrets in environment variables.
- Do not commit .env files.
- Reuse existing components and services wherever appropriate.
- Explain important architectural and code changes.
- Write maintainable, beginner-friendly code.
- Test existing functionality after significant changes.
- Ask before making destructive database or Git operations.
- Do not change the technology stack without approval.

## 10. Definition of Done

ReviseMate is considered ready when a student can:

1. Open the application.
2. Add or upload their own study material.
3. Generate notes, flashcards, quizzes and mind maps.
4. Edit and save generated resources.
5. Take quizzes and track performance.
6. Revisit previously generated content.
7. Run the application using Docker.
8. Access documented APIs.
9. Use the application reliably without predefined sample content.

The objective is a usable, functional AI-powered revision
platform, not just a collection of frontend pages.
