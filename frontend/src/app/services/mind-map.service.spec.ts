import { TestBed } from '@angular/core/testing';
import { HttpErrorResponse, provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting
} from '@angular/common/http/testing';
import { MindMapService, SubjectMindMap } from './mind-map.service';
import { environment } from '../../environments/environment';

describe('MindMapService', () => {
  let service: MindMapService;
  let httpMock: HttpTestingController;
  const baseUrl = `${environment.apiUrl}/mindmaps`;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()]
    });

    service = TestBed.inject(MindMapService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock.verify();
  });

  it('should fetch all mind maps via GET', () => {
    const mockMaps: SubjectMindMap[] = [
      {
        _id: 'm1',
        subject: 'DBMS',
        centralTopic: 'DBMS',
        topics: [{ title: 'Keys', subtopics: ['Primary Key'] }]
      }
    ];
    let result: SubjectMindMap[] | undefined;

    service.getAllMindMaps().subscribe((maps) => {
      result = maps;
    });

    const req = httpMock.expectOne(baseUrl);
    expect(req.request.method).toBe('GET');
    req.flush(mockMaps);

    expect(result).toEqual(mockMaps);
  });

  it('should encode the subject name when fetching a mind map via GET', () => {
    const mockMap: SubjectMindMap = {
      _id: 'm2',
      subject: 'C++ & OOP',
      centralTopic: 'C++ & OOP',
      topics: []
    };
    let result: SubjectMindMap | undefined;

    service.getMindMap('C++ & OOP').subscribe((map) => {
      result = map;
    });

    const req = httpMock.expectOne(`${baseUrl}/C%2B%2B%20%26%20OOP`);
    expect(req.request.method).toBe('GET');
    req.flush(mockMap);

    expect(result).toEqual(mockMap);
  });

  it('should encode the subject name and send centralTopic and topics via PUT', () => {
    const payload = {
      centralTopic: 'Computer Networks',
      topics: [{ title: 'Transport', subtopics: ['TCP', 'UDP'] }]
    };
    const saved: SubjectMindMap = {
      _id: 'm3',
      subject: 'Computer Networks',
      ...payload
    };
    let result: SubjectMindMap | undefined;

    service.saveMindMap('Computer Networks', payload).subscribe((map) => {
      result = map;
    });

    const req = httpMock.expectOne(`${baseUrl}/Computer%20Networks`);
    expect(req.request.method).toBe('PUT');
    expect(req.request.body).toEqual(payload);
    req.flush(saved);

    expect(result).toEqual(saved);
  });

  it('should encode the subject name when deleting a mind map via DELETE', () => {
    let result: { message: string } | undefined;

    service.deleteMindMap('Operating Systems').subscribe((res) => {
      result = res;
    });

    const req = httpMock.expectOne(`${baseUrl}/Operating%20Systems`);
    expect(req.request.method).toBe('DELETE');
    req.flush({ message: 'Mind map deleted successfully.' });

    expect(result).toEqual({ message: 'Mind map deleted successfully.' });
  });

  it('should propagate 404 errors when a subject mind map does not exist yet', () => {
    let capturedError: HttpErrorResponse | undefined;

    service.getMindMap('DBMS').subscribe({
      error: (err: HttpErrorResponse) => {
        capturedError = err;
      }
    });

    const req = httpMock.expectOne(`${baseUrl}/DBMS`);
    req.flush(
      { message: 'Mind map not found for this subject.' },
      { status: 404, statusText: 'Not Found' }
    );

    expect(capturedError?.status).toBe(404);
  });
});
