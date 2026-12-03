import { Routes } from '@angular/router';
import { Dashboard } from './dashboard/dashboard';
import { Subjects } from './subjects/subjects';
import { Notes } from './notes/notes';
import { MindMap } from './mind-map/mind-map';
import { Flashcards } from './flashcards/flashcards';
import { Quiz } from './quiz/quiz';
import { Revision } from './revision/revision';
import { QuizHistory } from './quiz-history/quiz-history';

export const routes: Routes = [
  {
    path: '',
    redirectTo: 'dashboard',
    pathMatch: 'full'
  },
  {
    path: 'dashboard',
    component: Dashboard
  },
  {
    path: 'subjects',
    component: Subjects
  },
  {
    path: 'notes',
    component: Notes
  },
  {
    path: 'mind-map',
    component: MindMap
  },
  {
    path: 'flashcards',
    component: Flashcards
  },
  {
    path: 'quiz',
    component: Quiz
  },
  {
    path: 'quiz/:subject',
    component: Quiz
  },
  {
    path: 'revision/:subject',
    component: Revision
  },
  {
    path: 'quiz-history',
    component: QuizHistory
  },
  {
    path: '**',
    redirectTo: 'dashboard'
  }
];