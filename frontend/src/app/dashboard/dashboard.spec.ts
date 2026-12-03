import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting
} from '@angular/common/http/testing';
import { provideRouter, Router } from '@angular/router';
import { vi } from 'vitest';
import { Dashboard } from './dashboard';
import { environment } from '../../environments/environment';

describe('Dashboard', () => {
  let component: Dashboard;
  let fixture: ComponentFixture<Dashboard>;
  let httpMock: HttpTestingController;
  let router: Router;

  const subjectsUrl = `${environment.apiUrl}/subjects`;
  const notesUrl = `${environment.apiUrl}/notes`;
  const flashcardsUrl = `${environment.apiUrl}/flashcards`;
  const attemptsUrl = `${environment.apiUrl}/quiz/attempts`;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [Dashboard],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([])
      ]
    }).compileComponents();

    fixture = TestBed.createComponent(Dashboard);
    component = fixture.componentInstance;
    httpMock = TestBed.inject(HttpTestingController);
    router = TestBed.inject(Router);
  });

  afterEach(() => {
    httpMock.verify();
    vi.restoreAllMocks();
  });

  it('should show loading state initially and compute all statistics and percentages', () => {
    fixture.detectChanges();
    expect(component.loading).toBe(true);
    expect(fixture.nativeElement.textContent).toContain(
      'Loading your dashboard...'
    );

    httpMock.expectOne(subjectsUrl).flush([
      { _id: '1', name: 'CN', normalizedName: 'cn' },
      { _id: '2', name: 'DBMS', normalizedName: 'dbms' },
      { _id: '3', name: 'OS', normalizedName: 'os' }
    ]);
    httpMock.expectOne(notesUrl).flush([
      { _id: 'n1' },
      { _id: 'n2' },
      { _id: 'n3' },
      { _id: 'n4' }
    ]);
    httpMock.expectOne(flashcardsUrl).flush([
      { _id: 'f1', status: 'known' },
      { _id: 'f2', status: 'known' },
      { _id: 'f3', status: 'needs-revision' }
    ]);
    httpMock.expectOne(attemptsUrl).flush([
      { _id: 'a1', subject: 'CN', score: 3, totalQuestions: 4 },
      { _id: 'a2', subject: 'DBMS', score: 4, totalQuestions: 4 }
    ]);
    fixture.detectChanges();

    expect(component.loading).toBe(false);
    expect(component.errorMessage).toBe('');
    expect(component.totalSubjects).toBe(3);
    expect(component.totalNotes).toBe(4);
    expect(component.totalFlashcards).toBe(3);
    expect(component.masteredFlashcards).toBe(2);
    expect(component.revisionProgress).toBe(67);
    expect(component.totalQuizAttempts).toBe(2);
    expect(component.averageQuizScore).toBe(88);

    const text = fixture.nativeElement.textContent;
    expect(text).toContain('67%');
    expect(text).toContain('88%');
  });

  it('should compute 0% safely when flashcards or quiz attempts are empty', () => {
    fixture.detectChanges();
    httpMock.expectOne(subjectsUrl).flush([]);
    httpMock.expectOne(notesUrl).flush([]);
    httpMock.expectOne(flashcardsUrl).flush([]);
    httpMock.expectOne(attemptsUrl).flush([]);
    fixture.detectChanges();

    expect(component.revisionProgress).toBe(0);
    expect(component.averageQuizScore).toBe(0);
    expect(component.errorMessage).toBe('');
  });

  it('should handle independent API failures without breaking other dashboard stats', () => {
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    fixture.detectChanges();
    httpMock.expectOne(subjectsUrl).flush([
      { _id: '1', name: 'CN', normalizedName: 'cn' },
      { _id: '2', name: 'DBMS', normalizedName: 'dbms' }
    ]);
    httpMock
      .expectOne(notesUrl)
      .flush({ message: 'Notes down' }, { status: 500, statusText: 'Err' });
    httpMock.expectOne(flashcardsUrl).flush([
      { _id: 'f1', status: 'known' },
      { _id: 'f2', status: 'needs-revision' }
    ]);
    httpMock
      .expectOne(attemptsUrl)
      .flush({ message: 'Attempts down' }, { status: 500, statusText: 'Err' });
    fixture.detectChanges();

    expect(component.loading).toBe(false);
    expect(component.errorMessage).toBe(
      'Some dashboard statistics could not be loaded. Please check your backend.'
    );
    expect(component.totalSubjects).toBe(2);
    expect(component.totalFlashcards).toBe(2);
    expect(component.masteredFlashcards).toBe(1);
    expect(component.revisionProgress).toBe(50);
    expect(component.totalNotes).toBe(0);
    expect(component.totalQuizAttempts).toBe(0);

    const text = fixture.nativeElement.textContent;
    expect(text).toContain(component.errorMessage);
    expect(text).toContain('50%');
    expect(consoleSpy).toHaveBeenCalledTimes(2);
  });

  it('should navigate to expected routes when stat cards are clicked and reload on refresh', () => {
    fixture.detectChanges();
    httpMock.expectOne(subjectsUrl).flush([]);
    httpMock.expectOne(notesUrl).flush([]);
    httpMock.expectOne(flashcardsUrl).flush([]);
    httpMock.expectOne(attemptsUrl).flush([]);
    fixture.detectChanges();

    const navigateSpy = vi
      .spyOn(router, 'navigate')
      .mockResolvedValue(true);

    const cards = Array.from(
      fixture.nativeElement.querySelectorAll('.stat-card')
    ) as HTMLElement[];

    cards[0].click();
    expect(navigateSpy).toHaveBeenLastCalledWith(['/notes']);

    cards[1].click();
    expect(navigateSpy).toHaveBeenLastCalledWith(['/subjects']);

    cards[2].click();
    expect(navigateSpy).toHaveBeenLastCalledWith(['/flashcards']);

    cards[5].click();
    expect(navigateSpy).toHaveBeenLastCalledWith(['/quiz']);

    const refreshBtn = fixture.nativeElement.querySelector(
      '.refresh-button'
    ) as HTMLButtonElement;
    refreshBtn.click();
    fixture.detectChanges();

    httpMock.expectOne(subjectsUrl).flush([{ _id: '1', name: 'OS', normalizedName: 'os' }]);
    httpMock.expectOne(notesUrl).flush([{ _id: 'n1' }]);
    httpMock.expectOne(flashcardsUrl).flush([]);
    httpMock.expectOne(attemptsUrl).flush([]);
    fixture.detectChanges();

    expect(component.totalSubjects).toBe(1);
    expect(component.totalNotes).toBe(1);
  });
});
