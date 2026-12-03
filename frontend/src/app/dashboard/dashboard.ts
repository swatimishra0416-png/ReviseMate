import { Router } from '@angular/router';
import { CommonModule } from '@angular/common';
import {
  Component,
  OnInit,
  ChangeDetectorRef
} from '@angular/core';
import { catchError, forkJoin, of } from 'rxjs';

import { SubjectsService } from '../services/subjects.service';
import { NotesService } from '../services/notes.service';
import {
  FlashcardsService,
  Flashcard
} from '../services/flashcards.service';
import {
  QuizService,
  QuizAttempt
} from '../services/quiz.service';

@Component({
  selector: 'app-dashboard',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './dashboard.html',
  styleUrl: './dashboard.css'
})
export class Dashboard implements OnInit {
  studentName = 'Swati';

  totalSubjects = 0;
  totalNotes = 0;
  totalFlashcards = 0;
  masteredFlashcards = 0;
  revisionProgress = 0;
  totalQuizAttempts = 0;
  averageQuizScore = 0;

  loading = true;
  errorMessage = '';

  constructor(
    private subjectsService: SubjectsService,
    private notesService: NotesService,
    private flashcardsService: FlashcardsService,
    private quizService: QuizService,
    private cdr: ChangeDetectorRef,
    private router: Router
  ) {}

  ngOnInit(): void {
    this.loadDashboardData();
  }

  loadDashboardData(): void {
    this.loading = true;
    this.errorMessage = '';

    forkJoin({
      subjects: this.subjectsService.getSubjects().pipe(
        catchError(error => {
          console.error('Could not load subjects:', error);
          return of(null);
        })
      ),
      notes: this.notesService.getNotes().pipe(
        catchError(error => {
          console.error('Could not load notes:', error);
          return of(null);
        })
      ),
      flashcards: this.flashcardsService.getFlashcards().pipe(
        catchError(error => {
          console.error('Could not load flashcards:', error);
          return of(null);
        })
      ),
      attempts: this.quizService.getAttempts().pipe(
        catchError(error => {
          console.error('Could not load quiz attempts:', error);
          return of(null);
        })
      )
    }).subscribe(({ subjects, notes, flashcards, attempts }) => {
      let hasError = false;

      if (subjects !== null) {
        this.totalSubjects = subjects.length;
      } else {
        hasError = true;
      }

      if (notes !== null) {
        this.totalNotes = notes.length;
      } else {
        hasError = true;
      }

      if (flashcards !== null) {
        this.totalFlashcards = flashcards.length;
        this.masteredFlashcards = flashcards.filter(
          (card: Flashcard) => card.status === 'known'
        ).length;
        this.revisionProgress = flashcards.length
          ? Math.round((this.masteredFlashcards / flashcards.length) * 100)
          : 0;
      } else {
        hasError = true;
      }

      if (attempts !== null) {
        this.totalQuizAttempts = attempts.length;
        this.averageQuizScore = attempts.length
          ? Math.round(
              attempts.reduce(
                (sum: number, attempt: QuizAttempt) =>
                  sum +
                  (attempt.totalQuestions > 0
                    ? (attempt.score / attempt.totalQuestions) * 100
                    : 0),
                0
              ) / attempts.length
            )
          : 0;
      } else {
        hasError = true;
      }

      if (hasError) {
        this.errorMessage =
          'Some dashboard statistics could not be loaded. Please check your backend.';
      }

      this.loading = false;
      this.cdr.detectChanges();
    });
  }

  navigateTo(path: string): void {
    this.router.navigate([path]);
  }
}
