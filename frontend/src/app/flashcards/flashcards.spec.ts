import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting
} from '@angular/common/http/testing';
import { vi } from 'vitest';
import { Flashcards } from './flashcards';
import { Flashcard } from '../services/flashcards.service';
import { Subject } from '../services/subjects.service';
import { environment } from '../../environments/environment';

describe('Flashcards', () => {
  let component: Flashcards;
  let fixture: ComponentFixture<Flashcards>;
  let httpMock: HttpTestingController;

  const subjectsUrl = `${environment.apiUrl}/subjects`;
  const flashcardsUrl = `${environment.apiUrl}/flashcards`;

  const mockSubjects: Subject[] = [
    { _id: 's1', name: 'Computer Networks', normalizedName: 'computer networks' },
    { _id: 's2', name: 'DBMS', normalizedName: 'dbms' }
  ];

  const mockCards: Flashcard[] = [
    {
      _id: 'f1',
      question: 'What is TCP?',
      answer: 'Reliable transport protocol.',
      subject: 'Computer Networks',
      status: 'known'
    },
    {
      _id: 'f2',
      question: 'What is DNS?',
      answer: 'Translates domains to IPs.',
      subject: ' computer networks ',
      status: 'needs-revision'
    },
    {
      _id: 'f3',
      question: 'What is ACID?',
      answer: 'Atomicity, Consistency, Isolation, Durability.',
      subject: 'dbms',
      status: 'needs-revision'
    }
  ];

  function flushInitialLoad(
    subjects: Subject[] = mockSubjects,
    cards: Flashcard[] = mockCards
  ): void {
    httpMock.expectOne(subjectsUrl).flush(subjects.map((s) => ({ ...s })));
    httpMock.expectOne(flashcardsUrl).flush(cards.map((c) => ({ ...c })));
    fixture.detectChanges();
  }

  function clickElement(selector: string): void {
    const el = fixture.nativeElement.querySelector(selector) as HTMLElement;
    el.click();
    fixture.detectChanges();
  }

  function setSelectValue(selector: string, value: string): void {
    const el = fixture.nativeElement.querySelector(selector) as HTMLSelectElement;
    el.value = value;
    el.dispatchEvent(new Event('change'));
    fixture.detectChanges();
  }

  function setTextareaValue(selector: string, value: string): void {
    const el = fixture.nativeElement.querySelector(selector) as HTMLTextAreaElement;
    el.value = value;
    el.dispatchEvent(new Event('input'));
    fixture.detectChanges();
  }

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [Flashcards],
      providers: [provideHttpClient(), provideHttpClientTesting()]
    }).compileComponents();

    fixture = TestBed.createComponent(Flashcards);
    component = fixture.componentInstance;
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock.verify();
    vi.restoreAllMocks();
  });

  it('should display loading states initially and render filtered cards and progress once loaded', () => {
    fixture.detectChanges();
    expect(component.isLoadingSubjects).toBe(true);
    expect(component.loading).toBe(true);
    expect(fixture.nativeElement.textContent).toContain('Loading subjects...');
    expect(fixture.nativeElement.textContent).toContain(
      'Loading your flashcards...'
    );

    flushInitialLoad();

    expect(component.selectedSubject).toBe('Computer Networks');
    expect(component.filteredFlashcards.map((c) => c._id)).toEqual(['f1', 'f2']);
    expect(component.knownCount).toBe(1);
    expect(component.progressPercentage).toBe(50);

    const text = fixture.nativeElement.textContent;
    expect(text).toContain('2 cards');
    expect(text).toContain('1 of 2 cards mastered');
    expect(text).toContain('50%');
    expect(text).toContain('What is TCP?');
  });

  it('should filter by subject on changeSubject and reset card index and flip state', async () => {
    fixture.detectChanges();
    flushInitialLoad();
    await fixture.whenStable();

    const navButtons = Array.from(
      fixture.nativeElement.querySelectorAll('.navigation button')
    ) as HTMLButtonElement[];
    navButtons[2].click();
    clickElement('button.flashcard');
    expect(component.currentIndex).toBe(1);
    expect(component.isFlipped).toBe(true);

    setSelectValue('#subjectFilter', 'DBMS');

    expect(component.selectedSubject).toBe('DBMS');
    expect(component.formSubject).toBe('DBMS');
    expect(component.currentIndex).toBe(0);
    expect(component.isFlipped).toBe(false);
    expect(component.filteredFlashcards.map((c) => c._id)).toEqual(['f3']);
    expect(fixture.nativeElement.textContent).toContain('What is ACID?');
    expect(component.progressPercentage).toBe(0);
  });

  it('should flip cards and navigate safely within bounds', () => {
    fixture.detectChanges();
    flushInitialLoad();

    expect(fixture.nativeElement.textContent).toContain('QUESTION');
    expect(fixture.nativeElement.textContent).toContain('What is TCP?');

    clickElement('button.flashcard');
    expect(component.isFlipped).toBe(true);
    expect(fixture.nativeElement.textContent).toContain('ANSWER');
    expect(fixture.nativeElement.textContent).toContain(
      'Reliable transport protocol.'
    );

    const prevButton = fixture.nativeElement.querySelectorAll(
      '.navigation button'
    )[0] as HTMLButtonElement;
    const nextButton = fixture.nativeElement.querySelectorAll(
      '.navigation button'
    )[2] as HTMLButtonElement;

    prevButton.click();
    fixture.detectChanges();
    expect(component.currentIndex).toBe(0);

    nextButton.click();
    fixture.detectChanges();
    expect(component.currentIndex).toBe(1);
    expect(component.isFlipped).toBe(false);
    expect(fixture.nativeElement.textContent).toContain('What is DNS?');

    nextButton.click();
    fixture.detectChanges();
    expect(component.currentIndex).toBe(1);

    prevButton.click();
    fixture.detectChanges();
    expect(component.currentIndex).toBe(0);
    expect(fixture.nativeElement.textContent).toContain('What is TCP?');
  });

  it('should validate, create, edit, cancel, and update flashcards', async () => {
    fixture.detectChanges();
    flushInitialLoad();
    await fixture.whenStable();

    setTextareaValue('#question', '   ');
    setTextareaValue('#answer', 'Answer');
    component.saveFlashcard();
    fixture.detectChanges();
    expect(component.errorMessage).toBe(
      'Please enter both a question and an answer.'
    );
    httpMock.expectNone(flashcardsUrl);

    setTextareaValue('#question', '  What is HTTP?  ');
    setTextareaValue('#answer', '  Application layer protocol.  ');
    setSelectValue('#formSubject', 'Computer Networks');
    component.saveFlashcard();

    const createReq = httpMock.expectOne(flashcardsUrl);
    expect(createReq.request.method).toBe('POST');
    expect(createReq.request.body).toEqual({
      question: 'What is HTTP?',
      answer: 'Application layer protocol.',
      subject: 'Computer Networks'
    });
    createReq.flush({
      _id: 'f4',
      question: 'What is HTTP?',
      answer: 'Application layer protocol.',
      subject: 'Computer Networks',
      status: 'needs-revision'
    });
    fixture.detectChanges();

    expect(component.successMessage).toBe('Flashcard saved successfully.');
    expect(component.currentCard?._id).toBe('f4');
    expect(fixture.nativeElement.textContent).toContain('What is HTTP?');

    setSelectValue('#subjectFilter', 'DBMS');
    clickElement('.card-actions .edit-button');
    expect(component.editingId).toBe('f3');
    expect(component.formSubject).toBe('DBMS');

    clickElement('.form-actions .secondary-button');
    expect(component.editingId).toBeNull();
    expect(component.question).toBe('');

    clickElement('.card-actions .edit-button');
    setTextareaValue('#question', 'What does ACID stand for?');
    component.saveFlashcard();

    const updateReq = httpMock.expectOne(`${flashcardsUrl}/f3`);
    expect(updateReq.request.method).toBe('PUT');
    expect(updateReq.request.body).toEqual({
      question: 'What does ACID stand for?',
      answer: 'Atomicity, Consistency, Isolation, Durability.',
      subject: 'DBMS'
    });
    updateReq.flush({
      _id: 'f3',
      question: 'What does ACID stand for?',
      answer: 'Atomicity, Consistency, Isolation, Durability.',
      subject: 'DBMS',
      status: 'needs-revision'
    });
    fixture.detectChanges();

    expect(component.successMessage).toBe('Flashcard updated successfully.');
    expect(component.selectedSubject).toBe('DBMS');
    expect(component.currentCard?.question).toBe('What does ACID stand for?');
  });

  it('should update flashcard status and recalculate progress', () => {
    fixture.detectChanges();
    flushInitialLoad();

    (
      fixture.nativeElement.querySelectorAll(
        '.navigation button'
      )[2] as HTMLButtonElement
    ).click();
    fixture.detectChanges();
    expect(component.currentCard?._id).toBe('f2');
    expect(component.progressPercentage).toBe(50);

    clickElement('.known-button');
    expect(component.updatingStatus).toBe(true);

    const patchReq = httpMock.expectOne(`${flashcardsUrl}/f2/status`);
    expect(patchReq.request.method).toBe('PATCH');
    expect(patchReq.request.body).toEqual({ status: 'known' });
    patchReq.flush({
      ...mockCards[1],
      status: 'known'
    });
    fixture.detectChanges();

    expect(component.updatingStatus).toBe(false);
    expect(component.successMessage).toBe('Marked as known!');
    expect(component.progressPercentage).toBe(100);
    expect(fixture.nativeElement.textContent).toContain('2 of 2 cards mastered');

    clickElement('.needs-revision-button');
    httpMock.expectOne(`${flashcardsUrl}/f2/status`).flush({
      ...mockCards[1],
      status: 'needs-revision'
    });
    fixture.detectChanges();

    expect(component.successMessage).toBe('Added back to your revision list.');
    expect(component.progressPercentage).toBe(50);
  });

  it('should confirm before deleting a flashcard and clamp index after deletion', () => {
    fixture.detectChanges();
    flushInitialLoad();

    const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(false);
    clickElement('.card-actions .delete-button');
    expect(confirmSpy).toHaveBeenCalledTimes(1);
    httpMock.expectNone(`${flashcardsUrl}/f1`);

    (
      fixture.nativeElement.querySelectorAll(
        '.navigation button'
      )[2] as HTMLButtonElement
    ).click();
    fixture.detectChanges();
    expect(component.currentIndex).toBe(1);

    confirmSpy.mockReturnValue(true);
    clickElement('.card-actions .delete-button');

    const delReq = httpMock.expectOne(`${flashcardsUrl}/f2`);
    expect(delReq.request.method).toBe('DELETE');
    delReq.flush({ message: 'Flashcard deleted successfully.' });
    fixture.detectChanges();

    expect(component.currentIndex).toBe(0);
    expect(component.filteredFlashcards.map((c) => c._id)).toEqual(['f1']);
    expect(component.successMessage).toBe('Flashcard deleted successfully.');
  });

  it('should handle API errors during loading, saving, status update, and deletion', async () => {
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    fixture.detectChanges();
    httpMock
      .expectOne(subjectsUrl)
      .flush({ message: 'Err' }, { status: 500, statusText: 'Err' });
    httpMock
      .expectOne(flashcardsUrl)
      .flush({ message: 'Err' }, { status: 500, statusText: 'Err' });
    fixture.detectChanges();

    expect(component.isLoadingSubjects).toBe(false);
    expect(component.loading).toBe(false);
    expect(component.errorMessage).toBe(
      'Could not load flashcards. Check that your backend is running.'
    );

    component.loadSubjects();
    component.loadFlashcards();
    flushInitialLoad();
    await fixture.whenStable();

    setTextareaValue('#question', 'Q');
    setTextareaValue('#answer', 'A');
    component.saveFlashcard();
    httpMock
      .expectOne(flashcardsUrl)
      .flush(
        { message: 'Enter a valid question, answer, and existing subject.' },
        { status: 400, statusText: 'Bad Request' }
      );
    fixture.detectChanges();
    expect(component.saving).toBe(false);
    expect(component.errorMessage).toBe(
      'Enter a valid question, answer, and existing subject.'
    );

    clickElement('.known-button');
    httpMock
      .expectOne(`${flashcardsUrl}/f1/status`)
      .flush(
        { message: 'Status error' },
        { status: 500, statusText: 'Err' }
      );
    fixture.detectChanges();
    expect(component.updatingStatus).toBe(false);
    expect(component.errorMessage).toBe('Status error');

    vi.spyOn(window, 'confirm').mockReturnValue(true);
    clickElement('.card-actions .delete-button');
    httpMock
      .expectOne(`${flashcardsUrl}/f1`)
      .flush({ message: 'Delete error' }, { status: 500, statusText: 'Err' });
    fixture.detectChanges();
    expect(component.errorMessage).toBe('Could not delete the flashcard.');
    expect(consoleSpy).toHaveBeenCalled();
  });
});
