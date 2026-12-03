import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting
} from '@angular/common/http/testing';
import { vi } from 'vitest';
import { Notes } from './notes';
import { StudyMaterial } from '../services/notes.service';
import { Subject } from '../services/subjects.service';
import { environment } from '../../environments/environment';

describe('Notes', () => {
  let component: Notes;
  let fixture: ComponentFixture<Notes>;
  let httpMock: HttpTestingController;

  const subjectsUrl = `${environment.apiUrl}/subjects`;
  const notesUrl = `${environment.apiUrl}/notes`;

  const mockSubjects: Subject[] = [
    { _id: 's1', name: 'Computer Networks', normalizedName: 'computer networks' },
    { _id: 's2', name: 'DBMS', normalizedName: 'dbms' }
  ];

  const mockNotes: StudyMaterial[] = [
    {
      _id: 'n1',
      title: 'TCP Basics',
      subject: 'Computer Networks',
      content: 'TCP guarantees reliable ordered delivery.'
    },
    {
      _id: 'n2',
      title: 'Normalization',
      subject: ' dbms ',
      content: '1NF, 2NF, and 3NF reduce redundancy.'
    }
  ];

  function flushInitialLoad(
    subjects: Subject[] = mockSubjects,
    notes: StudyMaterial[] = mockNotes
  ): void {
    httpMock.expectOne(subjectsUrl).flush(subjects.map((s) => ({ ...s })));
    httpMock.expectOne(notesUrl).flush(notes.map((n) => ({ ...n })));
    fixture.detectChanges();
  }

  function setInputValue(selector: string, value: string): void {
    const el = fixture.nativeElement.querySelector(selector) as
      | HTMLInputElement
      | HTMLTextAreaElement;
    el.value = value;
    el.dispatchEvent(new Event('input'));
    fixture.detectChanges();
  }

  function setSelectValue(selector: string, value: string): void {
    const el = fixture.nativeElement.querySelector(selector) as HTMLSelectElement;
    el.value = value;
    el.dispatchEvent(new Event('change'));
    fixture.detectChanges();
  }

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [Notes],
      providers: [provideHttpClient(), provideHttpClientTesting()]
    }).compileComponents();

    fixture = TestBed.createComponent(Notes);
    component = fixture.componentInstance;
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock.verify();
    vi.restoreAllMocks();
  });

  it('should show loading states initially and render subjects and saved notes once loaded', () => {
    fixture.detectChanges();
    expect(component.isLoadingSubjects).toBe(true);
    expect(component.isLoading).toBe(true);
    expect(fixture.nativeElement.textContent).toContain('Loading subjects...');
    expect(fixture.nativeElement.textContent).toContain(
      'Loading your saved materials...'
    );

    flushInitialLoad();

    expect(component.isLoadingSubjects).toBe(false);
    expect(component.isLoading).toBe(false);
    expect(component.selectedSubject).toBe('Computer Networks');
    expect(fixture.nativeElement.textContent).toContain('Showing 2 of 2 notes');
    expect(fixture.nativeElement.textContent).toContain('TCP Basics');
    expect(fixture.nativeElement.textContent).toContain('Normalization');
  });

  it('should filter notes by search text and case-insensitive subject matching, and clear filters', async () => {
    fixture.detectChanges();
    flushInitialLoad();
    await fixture.whenStable();

    setSelectValue('select[aria-label="Filter notes by subject"]', 'DBMS');
    expect(component.filteredMaterials.map((m) => m._id)).toEqual(['n2']);
    expect(fixture.nativeElement.textContent).toContain('Showing 1 of 2 notes');
    expect(fixture.nativeElement.textContent).toContain('Normalization');
    expect(fixture.nativeElement.textContent).not.toContain('TCP Basics');

    setSelectValue('select[aria-label="Filter notes by subject"]', '');
    setInputValue('input[type="search"]', 'reliable');
    expect(component.filteredMaterials.map((m) => m._id)).toEqual(['n1']);
    expect(fixture.nativeElement.textContent).toContain('Showing 1 of 2 notes');

    setInputValue('input[type="search"]', 'nonexistent-keyword');
    expect(fixture.nativeElement.textContent).toContain(
      'No matching notes found.'
    );

    (
      fixture.nativeElement.querySelector(
        '.clear-filters-button'
      ) as HTMLButtonElement
    ).click();
    fixture.detectChanges();
    expect(component.filteredMaterials.length).toBe(2);
    expect(fixture.nativeElement.textContent).toContain('Showing 2 of 2 notes');
  });

  it('should validate input, create a note, and reload notes on success', async () => {
    fixture.detectChanges();
    flushInitialLoad();
    await fixture.whenStable();

    setInputValue('#title', '   ');
    setInputValue('#material', 'Content');
    component.saveMaterial();
    fixture.detectChanges();
    expect(component.message).toBe('Please enter a title and study material.');
    httpMock.expectNone(notesUrl);

    setInputValue('#title', '  UDP Overview  ');
    setSelectValue('#subject', 'Computer Networks');
    setInputValue('#material', '  Connectionless datagrams  ');
    component.saveMaterial();

    const createReq = httpMock.expectOne(notesUrl);
    expect(createReq.request.method).toBe('POST');
    expect(createReq.request.body).toEqual({
      title: 'UDP Overview',
      subject: 'Computer Networks',
      content: 'Connectionless datagrams'
    });
    const createdNote: StudyMaterial = {
      _id: 'n3',
      title: 'UDP Overview',
      subject: 'Computer Networks',
      content: 'Connectionless datagrams'
    };
    createReq.flush(createdNote);

    const reloadReq = httpMock.expectOne(notesUrl);
    expect(reloadReq.request.method).toBe('GET');
    reloadReq.flush([createdNote, ...mockNotes.map((n) => ({ ...n }))]);
    fixture.detectChanges();

    expect(component.message).toBe('Study material saved successfully!');
    expect(component.materialTitle).toBe('');
    expect(component.studyMaterial).toBe('');
    expect(fixture.nativeElement.textContent).toContain('UDP Overview');
    expect(fixture.nativeElement.textContent).toContain('Showing 3 of 3 notes');
  });

  it('should populate canonical subject when editing, support cancelling, and update the UI on save', async () => {
    fixture.detectChanges();
    flushInitialLoad();
    await fixture.whenStable();

    const editButtons = Array.from(
      fixture.nativeElement.querySelectorAll('.edit-button')
    ) as HTMLButtonElement[];
    editButtons[1].click();
    fixture.detectChanges();

    expect(component.editingId).toBe('n2');
    expect(component.selectedSubject).toBe('DBMS');
    expect(component.message).toBe('Editing your study material.');
    expect(fixture.nativeElement.textContent).toContain('Cancel Edit');

    (
      fixture.nativeElement.querySelector('.cancel-button') as HTMLButtonElement
    ).click();
    fixture.detectChanges();
    expect(component.editingId).toBeNull();
    expect(component.materialTitle).toBe('');
    expect(component.message).toBe('Editing cancelled.');

    (
      fixture.nativeElement.querySelectorAll('.edit-button')[1] as HTMLButtonElement
    ).click();
    fixture.detectChanges();
    setInputValue('#title', 'Normalization Updated');
    setInputValue('#material', '1NF through BCNF');
    component.saveMaterial();

    const updateReq = httpMock.expectOne(`${notesUrl}/n2`);
    expect(updateReq.request.method).toBe('PUT');
    expect(updateReq.request.body).toEqual({
      title: 'Normalization Updated',
      subject: 'DBMS',
      content: '1NF through BCNF'
    });
    updateReq.flush({
      _id: 'n2',
      title: 'Normalization Updated',
      subject: 'DBMS',
      content: '1NF through BCNF'
    });
    fixture.detectChanges();

    expect(component.editingId).toBeNull();
    expect(component.message).toBe('Study material updated successfully!');
    expect(fixture.nativeElement.textContent).toContain('Normalization Updated');
  });

  it('should confirm before deleting a note and update UI when confirmed', () => {
    fixture.detectChanges();
    flushInitialLoad();

    const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(false);
    const deleteButtons = Array.from(
      fixture.nativeElement.querySelectorAll('.delete-button')
    ) as HTMLButtonElement[];
    deleteButtons[0].click();
    expect(confirmSpy).toHaveBeenCalledTimes(1);
    httpMock.expectNone(`${notesUrl}/n1`);

    confirmSpy.mockReturnValue(true);
    (
      fixture.nativeElement.querySelectorAll('.edit-button')[0] as HTMLButtonElement
    ).click();
    deleteButtons[0].click();

    const delReq = httpMock.expectOne(`${notesUrl}/n1`);
    expect(delReq.request.method).toBe('DELETE');
    delReq.flush({ message: 'Note deleted successfully.' });
    fixture.detectChanges();

    expect(component.editingId).toBeNull();
    expect(component.savedMaterials.map((m) => m._id)).toEqual(['n2']);
    expect(component.message).toBe('Study material deleted successfully!');
    expect(fixture.nativeElement.textContent).not.toContain('TCP Basics');
  });

  it('should load .txt files into the form, reject unsupported extensions, and handle read errors', async () => {
    fixture.detectChanges();
    flushInitialLoad();

    const pdfInput = {
      files: [{ name: 'slides.pdf', text: async () => '' }],
      value: 'slides.pdf'
    } as unknown as HTMLInputElement;
    await component.onFileSelected({ target: pdfInput } as unknown as Event);
    expect(component.message).toBe('Please select a .txt file.');
    expect(pdfInput.value).toBe('');

    const txtInput = {
      files: [
        {
          name: 'lecture-notes.txt',
          text: async () => 'OS scheduling algorithms'
        }
      ],
      value: 'lecture-notes.txt'
    } as unknown as HTMLInputElement;
    await component.onFileSelected({ target: txtInput } as unknown as Event);

    expect(component.materialTitle).toBe('lecture-notes');
    expect(component.studyMaterial).toBe('OS scheduling algorithms');
    expect(component.selectedFileName).toBe('lecture-notes.txt');
    expect(txtInput.value).toBe('');
    expect(fixture.nativeElement.textContent).toContain('lecture-notes.txt');

    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const brokenInput = {
      files: [
        {
          name: 'broken.txt',
          text: async () => {
            throw new Error('Disk read error');
          }
        }
      ],
      value: 'broken.txt'
    } as unknown as HTMLInputElement;
    await component.onFileSelected({ target: brokenInput } as unknown as Event);
    expect(component.message).toBe('Could not read the file. Please try again.');
    expect(consoleSpy).toHaveBeenCalled();
  });

  it('should handle API load and mutation errors gracefully', async () => {
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    fixture.detectChanges();
    httpMock
      .expectOne(subjectsUrl)
      .flush({ message: 'Down' }, { status: 500, statusText: 'Err' });
    httpMock
      .expectOne(notesUrl)
      .flush({ message: 'Down' }, { status: 500, statusText: 'Err' });
    fixture.detectChanges();

    expect(component.isLoadingSubjects).toBe(false);
    expect(component.isLoading).toBe(false);
    expect(component.message).toBe(
      'Could not load notes. Check that the backend is running.'
    );
    expect(fixture.nativeElement.textContent).toContain(
      'No subjects available. Please add a subject first.'
    );

    component.loadSubjects();
    httpMock.expectOne(subjectsUrl).flush(mockSubjects.map((s) => ({ ...s })));
    fixture.detectChanges();
    await fixture.whenStable();

    setInputValue('#title', 'Test');
    setInputValue('#material', 'Body');
    component.saveMaterial();
    httpMock
      .expectOne(notesUrl)
      .flush(
        { message: 'Study material cannot exceed 100,000 characters.' },
        { status: 400, statusText: 'Bad Request' }
      );
    fixture.detectChanges();

    expect(component.message).toBe(
      'Study material cannot exceed 100,000 characters.'
    );
    expect(consoleSpy).toHaveBeenCalled();
  });
});
