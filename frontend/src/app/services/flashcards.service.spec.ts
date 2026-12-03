import { TestBed } from '@angular/core/testing';
import { HttpErrorResponse, provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting
} from '@angular/common/http/testing';
import { Flashcard, FlashcardsService } from './flashcards.service';
import { environment } from '../../environments/environment';

describe('FlashcardsService', () => {
  let service: FlashcardsService;
  let httpMock: HttpTestingController;
  const baseUrl = `${environment.apiUrl}/flashcards`;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()]
    });

    service = TestBed.inject(FlashcardsService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock.verify();
  });

  it('should fetch flashcards via GET', () => {
    const mockCards: Flashcard[] = [
      {
        _id: 'f1',
        question: 'What is DNS?',
        answer: 'Translates domains to IPs.',
        subject: 'Computer Networks',
        status: 'needs-revision'
      }
    ];
    let result: Flashcard[] | undefined;

    service.getFlashcards().subscribe((cards) => {
      result = cards;
    });

    const req = httpMock.expectOne(baseUrl);
    expect(req.request.method).toBe('GET');
    req.flush(mockCards);

    expect(result).toEqual(mockCards);
  });

  it('should create a flashcard via POST', () => {
    const payload: Flashcard = {
      question: 'What is ACID?',
      answer: 'Atomicity, Consistency, Isolation, Durability',
      subject: 'DBMS'
    };
    const created: Flashcard = { _id: 'f2', ...payload, status: 'needs-revision' };
    let result: Flashcard | undefined;

    service.createFlashcard(payload).subscribe((card) => {
      result = card;
    });

    const req = httpMock.expectOne(baseUrl);
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual(payload);
    req.flush(created);

    expect(result).toEqual(created);
  });

  it('should update a flashcard via PUT', () => {
    const payload: Flashcard = {
      question: 'Updated Q',
      answer: 'Updated A',
      subject: 'DBMS'
    };
    const updated: Flashcard = { _id: 'f2', ...payload };
    let result: Flashcard | undefined;

    service.updateFlashcard('f2', payload).subscribe((card) => {
      result = card;
    });

    const req = httpMock.expectOne(`${baseUrl}/f2`);
    expect(req.request.method).toBe('PUT');
    expect(req.request.body).toEqual(payload);
    req.flush(updated);

    expect(result).toEqual(updated);
  });

  it('should update flashcard status via PATCH', () => {
    const updated: Flashcard = {
      _id: 'f2',
      question: 'Q',
      answer: 'A',
      subject: 'DBMS',
      status: 'known'
    };
    let result: Flashcard | undefined;

    service.updateStatus('f2', 'known').subscribe((card) => {
      result = card;
    });

    const req = httpMock.expectOne(`${baseUrl}/f2/status`);
    expect(req.request.method).toBe('PATCH');
    expect(req.request.body).toEqual({ status: 'known' });
    req.flush(updated);

    expect(result).toEqual(updated);
  });

  it('should delete a flashcard via DELETE', () => {
    let result: { message: string } | undefined;

    service.deleteFlashcard('f2').subscribe((res) => {
      result = res;
    });

    const req = httpMock.expectOne(`${baseUrl}/f2`);
    expect(req.request.method).toBe('DELETE');
    req.flush({ message: 'Flashcard deleted successfully.' });

    expect(result).toEqual({ message: 'Flashcard deleted successfully.' });
  });

  it('should propagate HTTP errors when updating status fails', () => {
    let capturedError: HttpErrorResponse | undefined;

    service.updateStatus('missing-id', 'known').subscribe({
      error: (err: HttpErrorResponse) => {
        capturedError = err;
      }
    });

    const req = httpMock.expectOne(`${baseUrl}/missing-id/status`);
    req.flush(
      { message: 'Flashcard not found.' },
      { status: 404, statusText: 'Not Found' }
    );

    expect(capturedError?.status).toBe(404);
  });
});
