import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting
} from '@angular/common/http/testing';
import { provideRouter, Router } from '@angular/router';
import { vi } from 'vitest';
import { Subjects } from './subjects';
import { Subject } from '../services/subjects.service';
import { environment } from '../../environments/environment';

describe('Subjects', () => {
  let component: Subjects;
  let fixture: ComponentFixture<Subjects>;
  let httpMock: HttpTestingController;
  let router: Router;
  const subjectsUrl = `${environment.apiUrl}/subjects`;

  const mockSubjects: Subject[] = [
    { _id: '1', name: 'Computer Networks', normalizedName: 'computer networks' },
    { _id: '2', name: 'DBMS', normalizedName: 'dbms' }
  ];

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [Subjects],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([])
      ]
    }).compileComponents();

    fixture = TestBed.createComponent(Subjects);
    component = fixture.componentInstance;
    httpMock = TestBed.inject(HttpTestingController);
    router = TestBed.inject(Router);
  });

  afterEach(() => {
    httpMock.verify();
    vi.restoreAllMocks();
  });

  it('should show loading state initially and render subjects once loaded', () => {
    fixture.detectChanges();
    expect(component.isLoading).toBe(true);
    expect(fixture.nativeElement.textContent).toContain('Loading subjects...');

    const req = httpMock.expectOne(subjectsUrl);
    expect(req.request.method).toBe('GET');
    req.flush(mockSubjects);
    fixture.detectChanges();

    expect(component.isLoading).toBe(false);
    expect(component.subjects).toEqual(mockSubjects);
    const headings = Array.from(
      fixture.nativeElement.querySelectorAll('.subject-card h2')
    ).map((el) => (el as HTMLElement).textContent?.trim());
    expect(headings).toEqual(['Computer Networks', 'DBMS']);
  });

  it('should display empty state when no subjects are returned and handle load error', () => {
    fixture.detectChanges();
    httpMock.expectOne(subjectsUrl).flush([]);
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('No subjects yet.');

    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    component.loadSubjects();
    fixture.detectChanges();

    httpMock
      .expectOne(subjectsUrl)
      .flush({ message: 'Server error' }, { status: 500, statusText: 'Err' });
    fixture.detectChanges();

    expect(component.isLoading).toBe(false);
    expect(component.errorMessage).toBe(
      'Could not load subjects. Please try again.'
    );
    expect(consoleSpy).toHaveBeenCalled();
  });

  it('should validate subject name before creating and handle create success/error', () => {
    fixture.detectChanges();
    httpMock.expectOne(subjectsUrl).flush(mockSubjects);

    component.newSubjectName = '   ';
    component.addSubject();
    expect(component.errorMessage).toBe('Please enter a subject name.');
    httpMock.expectNone(subjectsUrl);

    component.newSubjectName = 'A'.repeat(101);
    component.addSubject();
    expect(component.errorMessage).toBe(
      'Subject name cannot exceed 100 characters.'
    );
    httpMock.expectNone(subjectsUrl);

    component.newSubjectName = '  Operating Systems  ';
    component.addSubject();
    expect(component.isSaving).toBe(true);

    const req = httpMock.expectOne(subjectsUrl);
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({ name: 'Operating Systems' });
    req.flush({
      _id: '3',
      name: 'Operating Systems',
      normalizedName: 'operating systems'
    });
    fixture.detectChanges();

    expect(component.isSaving).toBe(false);
    expect(component.newSubjectName).toBe('');
    expect(component.subjects.length).toBe(3);
    expect(component.successMessage).toBe(
      '"Operating Systems" added successfully.'
    );

    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    component.newSubjectName = 'DBMS';
    component.addSubject();
    httpMock
      .expectOne(subjectsUrl)
      .flush(
        { message: 'This subject already exists.' },
        { status: 409, statusText: 'Conflict' }
      );
    fixture.detectChanges();

    expect(component.isSaving).toBe(false);
    expect(component.errorMessage).toBe('This subject already exists.');
    expect(consoleSpy).toHaveBeenCalled();
  });

  it('should rename a subject when modified and cancel without HTTP call when unchanged', () => {
    fixture.detectChanges();
    httpMock.expectOne(subjectsUrl).flush(mockSubjects);

    const target = component.subjects[1];
    component.startRename(target);
    expect(component.editingSubjectId).toBe('2');
    expect(component.editSubjectName).toBe('DBMS');

    component.renameSubject(target);
    httpMock.expectNone(`${subjectsUrl}/2`);
    expect(component.editingSubjectId).toBeNull();

    component.startRename(target);
    component.editSubjectName = '  Database Systems  ';
    component.renameSubject(target);

    const req = httpMock.expectOne(`${subjectsUrl}/2`);
    expect(req.request.method).toBe('PUT');
    expect(req.request.body).toEqual({ name: 'Database Systems' });
    req.flush({
      _id: '2',
      name: 'Database Systems',
      normalizedName: 'database systems'
    });
    fixture.detectChanges();

    expect(component.editingSubjectId).toBeNull();
    expect(component.subjects[1].name).toBe('Database Systems');
    expect(component.successMessage).toBe(
      'Subject renamed to "Database Systems".'
    );
  });

  it('should confirm before deleting a subject and update state on confirmation', () => {
    fixture.detectChanges();
    httpMock.expectOne(subjectsUrl).flush(mockSubjects);

    const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(false);
    component.deleteSubject(component.subjects[0]);
    expect(confirmSpy).toHaveBeenCalledTimes(1);
    httpMock.expectNone(`${subjectsUrl}/1`);

    confirmSpy.mockReturnValue(true);
    component.startRename(component.subjects[0]);
    component.deleteSubject(component.subjects[0]);

    const req = httpMock.expectOne(`${subjectsUrl}/1`);
    expect(req.request.method).toBe('DELETE');
    req.flush({ message: 'Subject deleted successfully.' });
    fixture.detectChanges();

    expect(component.subjects.map((s) => s._id)).toEqual(['2']);
    expect(component.editingSubjectId).toBeNull();
    expect(component.successMessage).toBe(
      '"Computer Networks" removed from your subject list.'
    );
  });

  it('should navigate to revision page for the selected subject', () => {
    fixture.detectChanges();
    httpMock.expectOne(subjectsUrl).flush(mockSubjects);

    const navigateSpy = vi
      .spyOn(router, 'navigate')
      .mockResolvedValue(true);
    component.startRevision(component.subjects[1]);

    expect(navigateSpy).toHaveBeenCalledWith(['/revision', 'DBMS']);
  });
});
