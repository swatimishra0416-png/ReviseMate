import { TestBed } from '@angular/core/testing';
import { HttpErrorResponse, provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting
} from '@angular/common/http/testing';
import {
  QuizAnswer,
  QuizAttempt,
  QuizQuestion,
  QuizService
} from './quiz.service';
import { environment } from '../../environments/environment';

describe('QuizService', () => {
  let service: QuizService;
  let httpMock: HttpTestingController;
  const questionsUrl = `${environment.apiUrl}/quiz/questions`;
  const attemptsUrl = `${environment.apiUrl}/quiz/attempts`;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()]
    });

    service = TestBed.inject(QuizService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock.verify();
  });

  it('should fetch questions for an encoded subject via GET', () => {
    const mockQuestions: QuizQuestion[] = [
      {
        _id: 'q1',
        subject: 'Computer Networks',
        question: 'Which protocol is reliable?',
        options: ['TCP', 'UDP', 'IP', 'ARP']
      }
    ];
    let result: QuizQuestion[] | undefined;

    service.getQuestions('Computer Networks').subscribe((questions) => {
      result = questions;
    });

    const req = httpMock.expectOne(
      `${questionsUrl}?subject=Computer%20Networks`
    );
    expect(req.request.method).toBe('GET');
    req.flush(mockQuestions);

    expect(result).toEqual(mockQuestions);
  });

  it('should fetch the answer and explanation for a question ID via GET', () => {
    const mockAnswer: QuizAnswer = {
      correctAnswer: 'TCP',
      explanation: 'TCP provides reliable ordered delivery.'
    };
    let result: QuizAnswer | undefined;

    service.getAnswer('q1').subscribe((answer) => {
      result = answer;
    });

    const req = httpMock.expectOne(`${questionsUrl}/q1/answer`);
    expect(req.request.method).toBe('GET');
    req.flush(mockAnswer);

    expect(result).toEqual(mockAnswer);
  });

  it('should save a quiz attempt via POST with subject, score, and totalQuestions', () => {
    const mockResponse = {
      message: 'Quiz attempt saved successfully.',
      attempt: {
        _id: 'a1',
        subject: 'DBMS',
        score: 3,
        totalQuestions: 3
      }
    };
    let result: { message: string; attempt: QuizAttempt } | undefined;

    service.saveAttempt('DBMS', 3, 3).subscribe((res) => {
      result = res;
    });

    const req = httpMock.expectOne(attemptsUrl);
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({
      subject: 'DBMS',
      score: 3,
      totalQuestions: 3
    });
    req.flush(mockResponse);

    expect(result).toEqual(mockResponse);
  });

  it('should fetch all attempts when no subject filter is supplied', () => {
    const mockAttempts: QuizAttempt[] = [
      { _id: 'a1', subject: 'DBMS', score: 2, totalQuestions: 3 }
    ];
    let result: QuizAttempt[] | undefined;

    service.getAttempts().subscribe((attempts) => {
      result = attempts;
    });

    const req = httpMock.expectOne(attemptsUrl);
    expect(req.request.method).toBe('GET');
    req.flush(mockAttempts);

    expect(result).toEqual(mockAttempts);
  });

  it('should fetch filtered attempts with encoded subject query parameter', () => {
    const mockAttempts: QuizAttempt[] = [
      { _id: 'a2', subject: 'C++ & OOP', score: 4, totalQuestions: 5 }
    ];
    let result: QuizAttempt[] | undefined;

    service.getAttempts('C++ & OOP').subscribe((attempts) => {
      result = attempts;
    });

    const req = httpMock.expectOne(
      `${attemptsUrl}?subject=C%2B%2B%20%26%20OOP`
    );
    expect(req.request.method).toBe('GET');
    req.flush(mockAttempts);

    expect(result).toEqual(mockAttempts);
  });

  it('should propagate HTTP errors when saving an attempt fails', () => {
    let capturedError: HttpErrorResponse | undefined;

    service.saveAttempt('DBMS', 5, 3).subscribe({
      error: (err: HttpErrorResponse) => {
        capturedError = err;
      }
    });

    const req = httpMock.expectOne(attemptsUrl);
    req.flush(
      { message: 'Score and total questions must be valid integers.' },
      { status: 400, statusText: 'Bad Request' }
    );

    expect(capturedError?.status).toBe(400);
  });
});
