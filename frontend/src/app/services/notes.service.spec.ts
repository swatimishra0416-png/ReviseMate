import { TestBed } from '@angular/core/testing';
import { HttpErrorResponse, provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting
} from '@angular/common/http/testing';
import { NotesService, StudyMaterial } from './notes.service';
import { environment } from '../../environments/environment';

describe('NotesService', () => {
  let service: NotesService;
  let httpMock: HttpTestingController;
  const baseUrl = `${environment.apiUrl}/notes`;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()]
    });

    service = TestBed.inject(NotesService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock.verify();
  });

  it('should fetch notes via GET', () => {
    const mockNotes: StudyMaterial[] = [
      { _id: 'n1', title: 'TCP Basics', subject: 'Computer Networks', content: 'Reliable stream' }
    ];
    let result: StudyMaterial[] | undefined;

    service.getNotes().subscribe((notes) => {
      result = notes;
    });

    const req = httpMock.expectOne(baseUrl);
    expect(req.request.method).toBe('GET');
    req.flush(mockNotes);

    expect(result).toEqual(mockNotes);
  });

  it('should create a note via POST', () => {
    const payload: StudyMaterial = {
      title: 'Normalization',
      subject: 'DBMS',
      content: '1NF, 2NF, 3NF'
    };
    const responseDoc: StudyMaterial = { _id: 'n2', ...payload };
    let result: StudyMaterial | undefined;

    service.createNote(payload).subscribe((note) => {
      result = note;
    });

    const req = httpMock.expectOne(baseUrl);
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual(payload);
    req.flush(responseDoc);

    expect(result).toEqual(responseDoc);
  });

  it('should update a note via PUT', () => {
    const payload: StudyMaterial = {
      title: 'Updated Title',
      subject: 'DBMS',
      content: 'Updated Content'
    };
    const responseDoc: StudyMaterial = { _id: 'n2', ...payload };
    let result: StudyMaterial | undefined;

    service.updateNote('n2', payload).subscribe((note) => {
      result = note;
    });

    const req = httpMock.expectOne(`${baseUrl}/n2`);
    expect(req.request.method).toBe('PUT');
    expect(req.request.body).toEqual(payload);
    req.flush(responseDoc);

    expect(result).toEqual(responseDoc);
  });

  it('should delete a note via DELETE', () => {
    let result: { message: string } | undefined;

    service.deleteNote('n2').subscribe((res) => {
      result = res;
    });

    const req = httpMock.expectOne(`${baseUrl}/n2`);
    expect(req.request.method).toBe('DELETE');
    req.flush({ message: 'Note deleted successfully.' });

    expect(result).toEqual({ message: 'Note deleted successfully.' });
  });

  it('should propagate HTTP errors on failed requests', () => {
    let capturedError: HttpErrorResponse | undefined;

    service
      .createNote({ title: '', subject: 'DBMS', content: 'Body' })
      .subscribe({
        error: (err: HttpErrorResponse) => {
          capturedError = err;
        }
      });

    const req = httpMock.expectOne(baseUrl);
    req.flush(
      { message: 'A non-empty title is required.' },
      { status: 400, statusText: 'Bad Request' }
    );

    expect(capturedError?.status).toBe(400);
    expect(capturedError?.error).toEqual({
      message: 'A non-empty title is required.'
    });
  });
});
