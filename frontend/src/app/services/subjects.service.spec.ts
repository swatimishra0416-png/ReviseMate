import { TestBed } from '@angular/core/testing';
import { HttpErrorResponse, provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting
} from '@angular/common/http/testing';
import { Subject, SubjectsService } from './subjects.service';
import { environment } from '../../environments/environment';

describe('SubjectsService', () => {
  let service: SubjectsService;
  let httpMock: HttpTestingController;
  const baseUrl = `${environment.apiUrl}/subjects`;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()]
    });

    service = TestBed.inject(SubjectsService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock.verify();
  });

  it('should fetch all subjects via GET', () => {
    const mockSubjects: Subject[] = [
      { _id: '1', name: 'Computer Networks', normalizedName: 'computer networks' },
      { _id: '2', name: 'DBMS', normalizedName: 'dbms' }
    ];
    let result: Subject[] | undefined;

    service.getSubjects().subscribe((data) => {
      result = data;
    });

    const req = httpMock.expectOne(baseUrl);
    expect(req.request.method).toBe('GET');
    req.flush(mockSubjects);

    expect(result).toEqual(mockSubjects);
  });

  it('should create a subject via POST with the expected payload', () => {
    const created: Subject = {
      _id: '3',
      name: 'Operating Systems',
      normalizedName: 'operating systems'
    };
    let result: Subject | undefined;

    service.createSubject('Operating Systems').subscribe((data) => {
      result = data;
    });

    const req = httpMock.expectOne(baseUrl);
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({ name: 'Operating Systems' });
    req.flush(created);

    expect(result).toEqual(created);
  });

  it('should update a subject via PUT', () => {
    const updated: Subject = {
      _id: '2',
      name: 'Database Systems',
      normalizedName: 'database systems'
    };
    let result: Subject | undefined;

    service.updateSubject('2', 'Database Systems').subscribe((data) => {
      result = data;
    });

    const req = httpMock.expectOne(`${baseUrl}/2`);
    expect(req.request.method).toBe('PUT');
    expect(req.request.body).toEqual({ name: 'Database Systems' });
    req.flush(updated);

    expect(result).toEqual(updated);
  });

  it('should delete a subject via DELETE', () => {
    let result: { message: string } | undefined;

    service.deleteSubject('2').subscribe((data) => {
      result = data;
    });

    const req = httpMock.expectOne(`${baseUrl}/2`);
    expect(req.request.method).toBe('DELETE');
    req.flush({ message: 'Subject deleted successfully.' });

    expect(result).toEqual({ message: 'Subject deleted successfully.' });
  });

  it('should propagate HTTP errors when creating or updating fails', () => {
    let capturedError: HttpErrorResponse | undefined;

    service.createSubject('DBMS').subscribe({
      error: (err: HttpErrorResponse) => {
        capturedError = err;
      }
    });

    const req = httpMock.expectOne(baseUrl);
    req.flush(
      { message: 'This subject already exists.' },
      { status: 409, statusText: 'Conflict' }
    );

    expect(capturedError?.status).toBe(409);
    expect(capturedError?.error).toEqual({
      message: 'This subject already exists.'
    });
  });

  describe('normalization helpers', () => {
    it('normalizeSubjectName trims whitespace, lowercases, and handles nullish/empty values', () => {
      expect(service.normalizeSubjectName('  DBMS  ')).toBe('dbms');
      expect(service.normalizeSubjectName('Computer Networks')).toBe(
        'computer networks'
      );
      expect(service.normalizeSubjectName('   ')).toBe('');
      expect(service.normalizeSubjectName('')).toBe('');
      expect(service.normalizeSubjectName(null)).toBe('');
      expect(service.normalizeSubjectName(undefined)).toBe('');
    });

    it('subjectsMatch compares subjects case-insensitively while rejecting empty values', () => {
      expect(service.subjectsMatch('DBMS', ' dbms ')).toBe(true);
      expect(service.subjectsMatch('  C++ ', 'c++')).toBe(true);
      expect(service.subjectsMatch('DBMS', 'DBMS II')).toBe(false);
      expect(service.subjectsMatch('', '')).toBe(false);
      expect(service.subjectsMatch('   ', '   ')).toBe(false);
      expect(service.subjectsMatch(null, 'DBMS')).toBe(false);
    });

    it('findMatchingSubjectName returns the canonical subject name or null', () => {
      const subjects = ['Computer Networks', 'DBMS', 'C (.NET)', 'C++'];

      expect(service.findMatchingSubjectName(subjects, ' dbms ')).toBe('DBMS');
      expect(
        service.findMatchingSubjectName(subjects, 'computer networks')
      ).toBe('Computer Networks');
      expect(service.findMatchingSubjectName(subjects, ' c (.net) ')).toBe(
        'C (.NET)'
      );
      expect(service.findMatchingSubjectName(subjects, 'C++')).toBe('C++');
      expect(service.findMatchingSubjectName(subjects, 'Physics')).toBeNull();
      expect(service.findMatchingSubjectName(subjects, '   ')).toBeNull();
      expect(service.findMatchingSubjectName(subjects, null)).toBeNull();
    });
  });
});
