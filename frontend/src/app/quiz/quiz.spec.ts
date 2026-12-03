import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting
} from '@angular/common/http/testing';
import { ActivatedRoute, convertToParamMap, Router } from '@angular/router';
import { BehaviorSubject } from 'rxjs';
import { vi } from 'vitest';
import { Quiz } from './quiz';
import { Subject } from '../services/subjects.service';
import { QuizQuestion } from '../services/quiz.service';
import { environment } from '../../environments/environment';

describe('Quiz', () => {
  let component: Quiz;
  let fixture: ComponentFixture<Quiz>;
  let httpMock: HttpTestingController;
  let paramMap$: BehaviorSubject<ReturnType<typeof convertToParamMap>>;
  let navigateCalls: Array<{ commands: unknown[]; extras?: unknown }>;

  const subjectsUrl = `${environment.apiUrl}/subjects`;
  const questionsUrl = `${environment.apiUrl}/quiz/questions`;
  const attemptsUrl = `${environment.apiUrl}/quiz/attempts`;

  const mockSubjects: Subject[] = [
    { _id: 's1', name: 'Computer Networks', normalizedName: 'computer networks' },
    { _id: 's2', name: 'DBMS', normalizedName: 'dbms' }
  ];

  const mockDbmsQuestions: QuizQuestion[] = [
    {
      _id: 'q1',
      subject: 'DBMS',
      question: 'What is a primary key?',
      options: ['Unique row ID', 'Duplicate key', 'Temp view', 'Log file']
    },
    {
      _id: 'q2',
      subject: 'DBMS',
      question: 'What does ACID stand for?',
      options: [
        'Atomicity, Consistency, Isolation, Durability',
        'Access, Control, Index, Data',
        'Array, Cache, Input, Disk',
        'None'
      ]
    }
  ];

  async function setupQuiz(
    initialSubject: string | null = null,
    subjects: Subject[] = mockSubjects
  ): Promise<void> {
    paramMap$ = new BehaviorSubject(
      convertToParamMap(initialSubject ? { subject: initialSubject } : {})
    );
    navigateCalls = [];

    const routerStub = {
      navigate: vi.fn((commands: unknown[], extras?: unknown) => {
        navigateCalls.push({ commands, extras });
        const nextSubject =
          Array.isArray(commands) && commands[0] === '/quiz' && commands[1]
            ? String(commands[1])
            : null;
        paramMap$.next(
          convertToParamMap(nextSubject ? { subject: nextSubject } : {})
        );
        return Promise.resolve(true);
      })
    };

    const routeStub = {
      snapshot: {
        get paramMap() {
          return paramMap$.value;
        }
      },
      paramMap: paramMap$.asObservable()
    };

    await TestBed.configureTestingModule({
      imports: [Quiz],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: Router, useValue: routerStub },
        { provide: ActivatedRoute, useValue: routeStub }
      ]
    }).compileComponents();

    fixture = TestBed.createComponent(Quiz);
    component = fixture.componentInstance;
    httpMock = TestBed.inject(HttpTestingController);

    fixture.detectChanges();
    // Flush subjects and embedded QuizHistory's initial attempts request
    httpMock.expectOne(subjectsUrl).flush(subjects.map((s) => ({ ...s })));
    httpMock.expectOne(attemptsUrl).flush([]);
    fixture.detectChanges();
  }

  afterEach(() => {
    try {
      httpMock?.verify();
    } finally {
      TestBed.resetTestingModule();
      vi.restoreAllMocks();
    }
  });

  it('should show subject selection when no route subject is given and load questions on selection', async () => {
    await setupQuiz(null);

    expect(component.showSubjectSelection).toBe(true);
    expect(fixture.nativeElement.textContent).toContain('Choose Your Quiz');
    expect(fixture.nativeElement.textContent).toContain('DBMS');

    component.selectSubject('DBMS');
    fixture.detectChanges();

    const qReq = httpMock.expectOne(`${questionsUrl}?subject=DBMS`);
    expect(qReq.request.method).toBe('GET');
    qReq.flush(mockDbmsQuestions.map((q) => ({ ...q })));
    fixture.detectChanges();

    expect(component.showSubjectSelection).toBe(false);
    expect(component.subjectName).toBe('DBMS');
    expect(fixture.nativeElement.textContent).toContain('DBMS Quiz');
    expect(fixture.nativeElement.textContent).toContain(
      'What is a primary key?'
    );
  });

  it('should canonicalize route subject casing and handle unavailable route subject', async () => {
    await setupQuiz('dbms');

    expect(navigateCalls[0]).toEqual({
      commands: ['/quiz', 'DBMS'],
      extras: { replaceUrl: true }
    });
    httpMock
      .expectOne(`${questionsUrl}?subject=DBMS`)
      .flush(mockDbmsQuestions.map((q) => ({ ...q })));
    fixture.detectChanges();
    expect(component.subjectName).toBe('DBMS');

    paramMap$.next(convertToParamMap({ subject: 'UnknownSubject' }));
    fixture.detectChanges();

    expect(component.showSubjectSelection).toBe(true);
    expect(component.errorMessage).toBe(
      'That subject is not available. Please choose a subject below.'
    );
  });

  it('should handle question loading errors and retry successfully, plus empty question list', async () => {
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    await setupQuiz('DBMS');

    httpMock
      .expectOne(`${questionsUrl}?subject=DBMS`)
      .flush({ message: 'Server error' }, { status: 500, statusText: 'Err' });
    fixture.detectChanges();

    expect(component.loading).toBe(false);
    expect(component.errorMessage).toContain('Could not load quiz questions');

    component.loadQuestions();
    httpMock.expectOne(`${questionsUrl}?subject=DBMS`).flush([]);
    fixture.detectChanges();
    expect(component.errorMessage).toBe(
      'No quiz questions are available for this subject yet.'
    );

    component.loadQuestions();
    httpMock
      .expectOne(`${questionsUrl}?subject=DBMS`)
      .flush(mockDbmsQuestions.map((q) => ({ ...q })));
    fixture.detectChanges();
    expect(component.errorMessage).toBe('');
    expect(component.questions.length).toBe(2);
    expect(consoleSpy).toHaveBeenCalled();
  });

  it('should verify answers, handle answer-check errors, calculate score, and refresh QuizHistory ONLY after successful save', async () => {
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    await setupQuiz('DBMS');
    httpMock
      .expectOne(`${questionsUrl}?subject=DBMS`)
      .flush(mockDbmsQuestions.map((q) => ({ ...q })));
    fixture.detectChanges();

    // Question 1: test answer-check API error then success (correct)
    component.selectAnswer('Unique row ID');
    component.submitAnswer();
    httpMock
      .expectOne(`${questionsUrl}/q1/answer`)
      .flush({ message: 'Error' }, { status: 500, statusText: 'Err' });
    fixture.detectChanges();
    expect(component.answerSubmitted).toBe(false);
    expect(component.answerError).toBe(
      'Could not check your answer. Please try again.'
    );

    component.submitAnswer();
    httpMock.expectOne(`${questionsUrl}/q1/answer`).flush({
      correctAnswer: 'Unique row ID',
      explanation: 'Uniquely identifies each row.'
    });
    fixture.detectChanges();

    expect(component.answerSubmitted).toBe(true);
    expect(component.score).toBe(1);
    expect(fixture.nativeElement.textContent).toContain('Correct!');
    expect(fixture.nativeElement.textContent).toContain(
      'Uniquely identifies each row.'
    );

    // Move to Question 2 and answer incorrectly
    (
      fixture.nativeElement.querySelector('.quiz-card .next-button') as HTMLButtonElement
    ).click();
    fixture.detectChanges();
    component.selectAnswer('None');
    component.submitAnswer();
    httpMock.expectOne(`${questionsUrl}/q2/answer`).flush({
      correctAnswer: 'Atomicity, Consistency, Isolation, Durability',
      explanation: 'Standard transaction properties.'
    });
    fixture.detectChanges();

    expect(component.score).toBe(1);
    expect(fixture.nativeElement.textContent).toContain('Not quite!');

    // Finish quiz via View Results button -> save attempt fails first: QuizHistory MUST NOT refresh
    (
      fixture.nativeElement.querySelector('.quiz-card .next-button') as HTMLButtonElement
    ).click();
    fixture.detectChanges();
    expect(component.quizFinished).toBe(true);
    expect(fixture.nativeElement.textContent).toContain('Your Score: 1 / 2');

    const failedSaveReq = httpMock.expectOne(attemptsUrl);
    expect(failedSaveReq.request.method).toBe('POST');
    expect(failedSaveReq.request.body).toEqual({
      subject: 'DBMS',
      score: 1,
      totalQuestions: 2
    });
    failedSaveReq.flush(
      { message: 'Save failed' },
      { status: 500, statusText: 'Err' }
    );
    fixture.detectChanges();

    expect(component.attemptSaved).toBe(false);
    expect(component.attemptSaveError).toBe(
      'Your score could not be saved. Please try again.'
    );
    httpMock.expectNone(attemptsUrl);

    // Retry saving via Retry Saving button -> succeeds -> QuizHistory refreshes via GET /api/quiz/attempts
    (
      fixture.nativeElement.querySelector('.quiz-result .next-button') as HTMLButtonElement
    ).click();
    const retrySaveReq = httpMock.expectOne(attemptsUrl);
    expect(retrySaveReq.request.method).toBe('POST');
    retrySaveReq.flush({
      message: 'Quiz attempt saved successfully.',
      attempt: {
        _id: 'a1',
        subject: 'DBMS',
        score: 1,
        totalQuestions: 2,
        completedAt: '2026-12-03T12:00:00.000Z'
      }
    });

    const historyRefreshReq = httpMock.expectOne(attemptsUrl);
    expect(historyRefreshReq.request.method).toBe('GET');
    historyRefreshReq.flush([
      {
        _id: 'a1',
        subject: 'DBMS',
        score: 1,
        totalQuestions: 2,
        completedAt: '2026-12-03T12:00:00.000Z'
      }
    ]);
    fixture.detectChanges();

    expect(component.attemptSaved).toBe(true);
    expect(fixture.nativeElement.textContent).toContain(
      'Your quiz result has been saved!'
    );
    expect(fixture.nativeElement.textContent).toContain('Score: 1 / 2');
    expect(consoleSpy).toHaveBeenCalled();
  });

  it('should support restarting quiz and switching back to subject selection', async () => {
    await setupQuiz('DBMS');
    httpMock
      .expectOne(`${questionsUrl}?subject=DBMS`)
      .flush(mockDbmsQuestions.map((q) => ({ ...q })));
    fixture.detectChanges();

    component.score = 2;
    component.quizFinished = true;
    component.attemptSaved = true;

    component.restartQuiz();
    expect(component.score).toBe(0);
    expect(component.quizFinished).toBe(false);
    expect(component.attemptSaved).toBe(false);

    httpMock
      .expectOne(`${questionsUrl}?subject=DBMS`)
      .flush(mockDbmsQuestions.map((q) => ({ ...q })));
    fixture.detectChanges();
    expect(component.currentQuestionIndex).toBe(0);

    component.chooseAnotherSubject();
    fixture.detectChanges();
    expect(component.showSubjectSelection).toBe(true);
    expect(component.subjectName).toBe('');
    expect(fixture.nativeElement.textContent).toContain('Choose Your Quiz');
  });
});
