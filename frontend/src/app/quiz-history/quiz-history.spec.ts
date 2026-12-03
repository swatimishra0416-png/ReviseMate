import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting
} from '@angular/common/http/testing';
import { vi } from 'vitest';
import { QuizHistory } from './quiz-history';
import { QuizAttempt } from '../services/quiz.service';
import { environment } from '../../environments/environment';

describe('QuizHistory', () => {
  let component: QuizHistory;
  let fixture: ComponentFixture<QuizHistory>;
  let httpMock: HttpTestingController;
  const attemptsUrl = `${environment.apiUrl}/quiz/attempts`;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [QuizHistory],
      providers: [provideHttpClient(), provideHttpClientTesting()]
    }).compileComponents();

    fixture = TestBed.createComponent(QuizHistory);
    component = fixture.componentInstance;
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock.verify();
    vi.restoreAllMocks();
  });

  it('should show loading state and render quiz attempts with summary stats', () => {
    const mockAttempts: QuizAttempt[] = [
      {
        _id: 'a1',
        subject: 'DBMS',
        score: 4,
        totalQuestions: 5,
        completedAt: '2026-11-30T10:00:00.000Z'
      },
      {
        _id: 'a2',
        subject: 'Operating Systems',
        score: 3,
        totalQuestions: 3,
        completedAt: '2026-11-29T10:00:00.000Z'
      }
    ];

    fixture.detectChanges();
    expect(component.loading).toBe(true);
    expect(fixture.nativeElement.textContent).toContain(
      'Loading your quiz history...'
    );

    const req = httpMock.expectOne(attemptsUrl);
    expect(req.request.method).toBe('GET');
    req.flush(mockAttempts);
    fixture.detectChanges();

    expect(component.loading).toBe(false);
    expect(component.attempts).toEqual(mockAttempts);
    expect(component.getPercentage(mockAttempts[0])).toBe(80);
    expect(component.getPercentage({ subject: 'X', score: 0, totalQuestions: 0 })).toBe(0);
    expect(component.getAveragePercentage()).toBe(90);

    const text = fixture.nativeElement.textContent;
    expect(text).toContain('Total Attempts');
    expect(text).toContain('90%');
    expect(text).toContain('DBMS');
    expect(text).toContain('Score: 4 / 5');
  });

  it('should render empty state when there are no quiz attempts', () => {
    fixture.detectChanges();
    httpMock.expectOne(attemptsUrl).flush([]);
    fixture.detectChanges();

    expect(component.loading).toBe(false);
    expect(component.getAveragePercentage()).toBe(0);
    expect(fixture.nativeElement.textContent).toContain(
      'No quizzes attempted yet'
    );
  });

  it('should render error message on API failure and reload when loadHistory() is called', () => {
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    fixture.detectChanges();
    httpMock
      .expectOne(attemptsUrl)
      .flush({ message: 'DB error' }, { status: 500, statusText: 'Err' });
    fixture.detectChanges();

    expect(component.loading).toBe(false);
    expect(component.errorMessage).toBe(
      'Could not load quiz history. Please check that the backend is running.'
    );
    expect(fixture.nativeElement.textContent).toContain(
      component.errorMessage
    );

    component.loadHistory();
    expect(component.loading).toBe(true);
    expect(component.errorMessage).toBe('');

    const retryReq = httpMock.expectOne(attemptsUrl);
    retryReq.flush([
      { _id: 'a3', subject: 'Computer Networks', score: 2, totalQuestions: 2 }
    ]);
    fixture.detectChanges();

    expect(component.loading).toBe(false);
    expect(component.attempts.length).toBe(1);
    expect(fixture.nativeElement.textContent).toContain('Computer Networks');
    expect(consoleSpy).toHaveBeenCalled();
  });
});
