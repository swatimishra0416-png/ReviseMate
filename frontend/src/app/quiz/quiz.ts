
import {
  Component,
  ChangeDetectorRef,
  DestroyRef,
  OnInit,
  ViewChild,
  inject
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
import { Subscription } from 'rxjs';
import { QuizHistory } from '../quiz-history/quiz-history';

import {
  QuizService,
  QuizQuestion,
  QuizAnswer
} from '../services/quiz.service';
import { SubjectsService } from '../services/subjects.service';

@Component({
  standalone: true,
  imports: [QuizHistory],
  selector: 'app-quiz',
  styleUrl: './quiz.css',
  templateUrl: './quiz.html',
})
export class Quiz implements OnInit {
  private readonly destroyRef = inject(DestroyRef);

  @ViewChild(QuizHistory)
  private quizHistory?: QuizHistory;

  subjectName = '';
  showSubjectSelection = false;

  subjects: string[] = [];
  isLoadingSubjects = true;
  private subjectsLoaded = false;
  private activeQuestionsSub: Subscription | null = null;
  private questionsRequestId = 0;

  questions: QuizQuestion[] = [];

  currentQuestionIndex = 0;
  selectedAnswer = '';
  score = 0;

  quizFinished = false;
  answerSubmitted = false;

  loading = true;
  loadingAnswer = false;

  errorMessage = '';
  answerError = '';
  currentAnswer: QuizAnswer | null = null;

  savingAttempt = false;
  attemptSaved = false;
  attemptSaveError = '';

  constructor(
    private route: ActivatedRoute,
    private router: Router,
    private quizService: QuizService,
    private subjectsService: SubjectsService,
    private cdr: ChangeDetectorRef
  ) {}

  ngOnInit(): void {
    this.loadSubjects();

    this.route.paramMap
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(params => {
        if (!this.subjectsLoaded) {
          return;
        }

        this.applyRouteSubject(params.get('subject'));
        this.cdr.detectChanges();
      });
  }

  // Load subjects dynamically from MongoDB.
  loadSubjects(): void {
    this.isLoadingSubjects = true;

    this.subjectsService.getSubjects()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (data) => {
          this.subjects = data.map(subject => subject.name);
          this.subjectsLoaded = true;
          this.isLoadingSubjects = false;

          this.applyRouteSubject(this.route.snapshot.paramMap.get('subject'));
          this.cdr.detectChanges();
        },
        error: (error) => {
          console.error('Could not load subjects:', error);
          this.isLoadingSubjects = false;
          this.loading = false;
          this.showSubjectSelection = true;
          this.errorMessage =
            'Could not load subjects. Check that your backend is running.';
          this.cdr.detectChanges();
        }
      });
  }

  private applyRouteSubject(routeSubject: string | null): void {
    const matchedSubject = this.subjectsService.findMatchingSubjectName(
      this.subjects,
      routeSubject
    );

    if (routeSubject && matchedSubject) {
      if (routeSubject !== matchedSubject) {
        this.router.navigate(['/quiz', matchedSubject], { replaceUrl: true });
        return;
      }

      if (
        this.subjectName === matchedSubject &&
        !this.showSubjectSelection
      ) {
        return;
      }

      this.subjectName = matchedSubject;
      this.showSubjectSelection = false;
      this.resetQuizProgress();
      this.loadQuestions();
      return;
    }

    this.activeQuestionsSub?.unsubscribe();
    this.subjectName = '';
    this.showSubjectSelection = true;
    this.questions = [];
    this.loading = false;
    this.resetQuizProgress();

    if (routeSubject) {
      this.errorMessage =
        'That subject is not available. Please choose a subject below.';
    } else if (this.subjects.length === 0) {
      this.errorMessage =
        'No subjects available. Please add a subject first.';
    } else {
      this.errorMessage = '';
    }
  }

  private resetQuizProgress(): void {
    this.currentQuestionIndex = 0;
    this.selectedAnswer = '';
    this.score = 0;
    this.quizFinished = false;
    this.answerSubmitted = false;
    this.currentAnswer = null;
    this.answerError = '';
    this.savingAttempt = false;
    this.attemptSaved = false;
    this.attemptSaveError = '';
  }

  get currentQuestion(): QuizQuestion | undefined {
    return this.questions[this.currentQuestionIndex];
  }

  // Load questions for the selected subject.
  loadQuestions(): void {
    const targetSubject = this.subjectName;
    if (!targetSubject) {
      return;
    }

    this.activeQuestionsSub?.unsubscribe();
    const requestId = ++this.questionsRequestId;

    this.loading = true;
    this.errorMessage = '';
    this.answerError = '';

    this.activeQuestionsSub = this.quizService
      .getQuestions(targetSubject)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (questions) => {
          if (
            requestId !== this.questionsRequestId ||
            this.subjectName !== targetSubject
          ) {
            return;
          }

          this.questions = questions;
          this.resetQuizProgress();
          this.loading = false;

          if (questions.length === 0) {
            this.errorMessage =
              'No quiz questions are available for this subject yet.';
          }

          this.cdr.detectChanges();
        },
        error: (error) => {
          if (
            requestId !== this.questionsRequestId ||
            this.subjectName !== targetSubject
          ) {
            return;
          }

          console.error('Could not load quiz questions:', error);

          this.loading = false;
          this.errorMessage =
            'Could not load quiz questions. Please check that the backend is running and try again.';

          this.cdr.detectChanges();
        }
      });
  }

  selectSubject(subject: string): void {
    const matchedSubject = this.subjectsService.findMatchingSubjectName(
      this.subjects,
      subject
    );
    if (!matchedSubject) {
      return;
    }

    this.errorMessage = '';
    this.router.navigate(['/quiz', matchedSubject]);
  }

  chooseAnotherSubject(): void {
    this.activeQuestionsSub?.unsubscribe();
    this.showSubjectSelection = true;
    this.subjectName = '';
    this.questions = [];
    this.errorMessage = '';
    this.resetQuizProgress();

    this.router.navigate(['/quiz']);
  }

  selectAnswer(option: string): void {
    if (this.answerSubmitted || this.loadingAnswer) {
      return;
    }

    this.selectedAnswer = option;
  }

  // Check the selected answer using the backend.
  submitAnswer(): void {
    if (
      !this.selectedAnswer ||
      this.answerSubmitted ||
      this.loadingAnswer ||
      !this.currentQuestion
    ) {
      return;
    }

    this.loadingAnswer = true;
    this.answerError = '';

    this.quizService.getAnswer(this.currentQuestion._id).subscribe({
      next: (answer) => {
        this.currentAnswer = answer;

        if (this.selectedAnswer === answer.correctAnswer) {
          this.score++;
        }

        this.answerSubmitted = true;
        this.loadingAnswer = false;

        this.cdr.detectChanges();
      },
      error: (error) => {
        console.error('Could not load the answer:', error);

        this.loadingAnswer = false;
        this.answerError =
          'Could not check your answer. Please try again.';

        this.cdr.detectChanges();
      }
    });
  }

  // Move to the next question or finish the quiz.
  nextQuestion(): void {
    if (!this.answerSubmitted) {
      return;
    }

    if (this.currentQuestionIndex < this.questions.length - 1) {
      this.currentQuestionIndex++;
      this.selectedAnswer = '';
      this.answerSubmitted = false;
      this.currentAnswer = null;
      this.answerError = '';
    } else {
      this.quizFinished = true;
      this.saveQuizAttempt();
    }
  }

  // Save the completed quiz attempt to MongoDB.
  saveQuizAttempt(): void {
    if (this.savingAttempt || this.attemptSaved) {
      return;
    }

    if (this.questions.length === 0) {
      return;
    }

    this.savingAttempt = true;
    this.attemptSaveError = '';

    this.quizService
      .saveAttempt(
        this.subjectName,
        this.score,
        this.questions.length
      )
      .subscribe({
        next: (response) => {
          console.log(response.message);

          this.savingAttempt = false;
          this.attemptSaved = true;
          this.quizHistory?.loadHistory();

          this.cdr.detectChanges();
        },
        error: (error) => {
          console.error('Could not save quiz attempt:', error);

          this.savingAttempt = false;
          this.attemptSaveError =
            'Your score could not be saved. Please try again.';

          this.cdr.detectChanges();
        }
      });
  }

  // Restart the current quiz.
  restartQuiz(): void {
    this.currentQuestionIndex = 0;
    this.selectedAnswer = '';
    this.score = 0;
    this.quizFinished = false;
    this.answerSubmitted = false;
    this.currentAnswer = null;
    this.answerError = '';

    this.savingAttempt = false;
    this.attemptSaved = false;
    this.attemptSaveError = '';

    this.loadQuestions();
  }
}
