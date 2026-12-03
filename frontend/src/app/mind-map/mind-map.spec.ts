import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting
} from '@angular/common/http/testing';
import { ActivatedRoute, convertToParamMap, Router } from '@angular/router';
import { BehaviorSubject } from 'rxjs';
import { vi } from 'vitest';
import { MindMap } from './mind-map';
import { Subject } from '../services/subjects.service';
import { SubjectMindMap } from '../services/mind-map.service';
import { environment } from '../../environments/environment';

describe('MindMap', () => {
  let component: MindMap;
  let fixture: ComponentFixture<MindMap>;
  let httpMock: HttpTestingController;
  let queryParamMap$: BehaviorSubject<ReturnType<typeof convertToParamMap>>;
  let navigateCalls: Array<{ queryParams?: Record<string, unknown>; replaceUrl?: boolean }>;

  const subjectsUrl = `${environment.apiUrl}/subjects`;
  const mindMapsUrl = `${environment.apiUrl}/mindmaps`;

  const defaultSubjects: Subject[] = [
    { _id: '1', name: 'Computer Networks', normalizedName: 'computer networks' },
    { _id: '2', name: 'DBMS', normalizedName: 'dbms' },
    { _id: '3', name: 'Operating Systems', normalizedName: 'operating systems' }
  ];

  async function setupComponent(
    initialSubject: string | null = 'DBMS',
    subjects: Subject[] = defaultSubjects,
    autoFlushMap = true
  ): Promise<void> {
    queryParamMap$ = new BehaviorSubject(
      convertToParamMap(initialSubject !== null ? { subject: initialSubject } : {})
    );
    navigateCalls = [];

    const routerStub = {
      navigate: vi.fn(
        (_commands: unknown[], extras?: { queryParams?: Record<string, unknown>; replaceUrl?: boolean }) => {
          if (extras) {
            navigateCalls.push(extras);
          }
          const q = extras?.queryParams;
          if (q && 'subject' in q) {
            queryParamMap$.next(
              convertToParamMap({ subject: String(q['subject']) })
            );
          }
          return Promise.resolve(true);
        }
      )
    };

    const routeStub = {
      snapshot: {
        get queryParamMap() {
          return queryParamMap$.value;
        }
      },
      queryParamMap: queryParamMap$.asObservable()
    };

    await TestBed.configureTestingModule({
      imports: [MindMap],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: Router, useValue: routerStub },
        { provide: ActivatedRoute, useValue: routeStub }
      ]
    }).compileComponents();

    fixture = TestBed.createComponent(MindMap);
    component = fixture.componentInstance;
    httpMock = TestBed.inject(HttpTestingController);

    fixture.detectChanges();
    httpMock.expectOne(subjectsUrl).flush(subjects.map((s) => ({ ...s })));
    fixture.detectChanges();

    if (autoFlushMap && subjects.length > 0 && component.subjectName) {
      const target = component.subjectName;
      httpMock
        .expectOne(`${mindMapsUrl}/${encodeURIComponent(target)}`)
        .flush({
          _id: `map-${target}`,
          subject: target,
          centralTopic: `${target} Central`,
          topics: [{ title: `${target} Topic 1`, subtopics: ['Sub 1'] }]
        } satisfies SubjectMindMap);
      fixture.detectChanges();
    }
  }

  afterEach(() => {
    try {
      httpMock?.verify();
    } finally {
      TestBed.resetTestingModule();
      vi.restoreAllMocks();
    }
  });

  it('should load subjects and mind map, and support adding, expanding/collapsing, and deleting topics and subtopics', async () => {
    await setupComponent('DBMS');

    expect(component.subjectName).toBe('DBMS');
    expect(component.message).toBe('Mind map loaded from database.');
    expect(fixture.nativeElement.textContent).toContain('DBMS Mind Map');
    expect(fixture.nativeElement.textContent).toContain('DBMS Topic 1');

    // Add topic validation
    component.newTopicTitle = '   ';
    component.addTopic();
    expect(component.message).toBe('Please enter a topic name.');
    httpMock.expectNone(`${mindMapsUrl}/DBMS`);

    // Add valid topic
    component.newTopicTitle = 'Transactions';
    component.addTopic();
    const addTopicReq = httpMock.expectOne(`${mindMapsUrl}/DBMS`);
    expect(addTopicReq.request.method).toBe('PUT');
    expect(addTopicReq.request.body.topics.map((t: { title: string }) => t.title)).toEqual([
      'DBMS Topic 1',
      'Transactions'
    ]);
    addTopicReq.flush({
      subject: 'DBMS',
      centralTopic: 'DBMS Central',
      topics: [
        { title: 'DBMS Topic 1', subtopics: ['Sub 1'] },
        { title: 'Transactions', subtopics: [] }
      ]
    });
    fixture.detectChanges();
    expect(component.message).toBe('Changes saved to database.');

    // Add subtopic and auto-expand
    component.selectedTopicTitle = 'Transactions';
    component.newSubtopicTitle = 'ACID';
    component.addSubtopic();
    const addSubReq = httpMock.expectOne(`${mindMapsUrl}/DBMS`);
    expect(addSubReq.request.method).toBe('PUT');
    addSubReq.flush({
      subject: 'DBMS',
      centralTopic: 'DBMS Central',
      topics: [
        { title: 'DBMS Topic 1', subtopics: ['Sub 1'] },
        { title: 'Transactions', subtopics: ['ACID'] }
      ]
    });
    fixture.detectChanges();
    expect(component.expandedTopics).toContain('Transactions');
    expect(fixture.nativeElement.textContent).toContain('ACID');

    // Expand all / collapse all / toggle
    component.expandAll();
    fixture.detectChanges();
    expect(component.expandedTopics).toEqual(['DBMS Topic 1', 'Transactions']);

    component.toggleTopic('Transactions');
    fixture.detectChanges();
    expect(component.expandedTopics).toEqual(['DBMS Topic 1']);

    component.collapseAll();
    fixture.detectChanges();
    expect(component.expandedTopics).toEqual([]);

    // Delete subtopic
    component.deleteSubtopic('DBMS Topic 1', 'Sub 1');
    httpMock.expectOne(`${mindMapsUrl}/DBMS`).flush({
      subject: 'DBMS',
      centralTopic: 'DBMS Central',
      topics: [
        { title: 'DBMS Topic 1', subtopics: [] },
        { title: 'Transactions', subtopics: ['ACID'] }
      ]
    });
    fixture.detectChanges();

    // Delete topic
    component.selectedTopicTitle = 'Transactions';
    component.deleteTopic('Transactions');
    httpMock.expectOne(`${mindMapsUrl}/DBMS`).flush({
      subject: 'DBMS',
      centralTopic: 'DBMS Central',
      topics: [{ title: 'DBMS Topic 1', subtopics: [] }]
    });
    fixture.detectChanges();
    expect(component.selectedTopicTitle).toBe('');
    expect(component.currentMindMap?.topics.length).toBe(1);
  });

  it('should initialize and save mind map on 404 for both sample and new subjects', async () => {
    await setupComponent('Economics', [
      { _id: '10', name: 'Economics', normalizedName: 'economics' }
    ], false);

    const getReq = httpMock.expectOne(`${mindMapsUrl}/Economics`);
    getReq.flush({ message: 'Not found' }, { status: 404, statusText: 'Not Found' });

    const putReq = httpMock.expectOne(`${mindMapsUrl}/Economics`);
    expect(putReq.request.method).toBe('PUT');
    expect(putReq.request.body).toEqual({
      centralTopic: 'Economics',
      topics: []
    });
    putReq.flush({
      subject: 'Economics',
      centralTopic: 'Economics',
      topics: []
    });
    fixture.detectChanges();

    expect(component.isLoading).toBe(false);
    expect(component.isSaving).toBe(false);
    expect(component.message).toBe('Mind map saved to database.');
  });

  it('should handle API errors when loading subjects or mind maps', async () => {
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    queryParamMap$ = new BehaviorSubject(convertToParamMap({ subject: 'DBMS' }));

    await TestBed.configureTestingModule({
      imports: [MindMap],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: Router, useValue: { navigate: vi.fn() } },
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: { queryParamMap: queryParamMap$.value },
            queryParamMap: queryParamMap$.asObservable()
          }
        }
      ]
    }).compileComponents();

    fixture = TestBed.createComponent(MindMap);
    component = fixture.componentInstance;
    httpMock = TestBed.inject(HttpTestingController);
    fixture.detectChanges();

    httpMock
      .expectOne(subjectsUrl)
      .flush({ message: 'Err' }, { status: 500, statusText: 'Err' });
    fixture.detectChanges();
    expect(component.isLoading).toBe(false);
    expect(component.message).toBe(
      'Could not load subjects. Check that your backend is running.'
    );

    component.loadSubjects();
    httpMock.expectOne(subjectsUrl).flush(defaultSubjects);
    httpMock
      .expectOne(`${mindMapsUrl}/DBMS`)
      .flush({ message: 'Server error' }, { status: 500, statusText: 'Err' });
    fixture.detectChanges();

    expect(component.isLoading).toBe(false);
    expect(component.message).toBe(
      'Could not connect to the Mind Maps API. Check your backend.'
    );
    expect(consoleSpy).toHaveBeenCalled();
  });

  // Regression Scenarios 1 & 2
  it('Regression 1 & 2: switching subjects during pending save keeps B usable and retains A saved map', async () => {
    await setupComponent('DBMS');

    component.newTopicTitle = 'Indexes';
    component.addTopic();
    expect(component.isSaving).toBe(true);
    const pendingSaveA = httpMock.expectOne(`${mindMapsUrl}/DBMS`);

    component.changeSubject('Operating Systems');
    fixture.detectChanges();
    httpMock.expectOne(`${mindMapsUrl}/Operating%20Systems`).flush({
      subject: 'Operating Systems',
      centralTopic: 'Operating Systems Central',
      topics: []
    });
    fixture.detectChanges();

    expect(component.subjectName).toBe('Operating Systems');
    expect(component.isSaving).toBe(false);
    const expandBtn = fixture.nativeElement.querySelector(
      '.mind-map-controls button'
    ) as HTMLButtonElement;
    expect(expandBtn.disabled).toBe(false);

    pendingSaveA.flush({
      subject: 'DBMS',
      centralTopic: 'DBMS Central',
      topics: [
        { title: 'DBMS Topic 1', subtopics: ['Sub 1'] },
        { title: 'Indexes', subtopics: [] }
      ]
    });
    fixture.detectChanges();

    expect(component.subjectName).toBe('Operating Systems');
    expect(component.isSaving).toBe(false);
    expect(component.message).toBe('Mind map loaded from database.');
    expect(
      component.mindMapsBySubject['DBMS'].topics.some((t) => t.title === 'Indexes')
    ).toBe(true);
  });

  // Regression Scenario 3
  it('Regression 3: failed save for A after switching does not show error or lock B', async () => {
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    await setupComponent('DBMS');

    component.newTopicTitle = 'Indexes';
    component.addTopic();
    const pendingSaveA = httpMock.expectOne(`${mindMapsUrl}/DBMS`);

    component.changeSubject('Computer Networks');
    fixture.detectChanges();
    httpMock.expectOne(`${mindMapsUrl}/Computer%20Networks`).flush({
      subject: 'Computer Networks',
      centralTopic: 'Computer Networks Central',
      topics: []
    });
    fixture.detectChanges();

    pendingSaveA.flush(
      { message: 'Save failed' },
      { status: 500, statusText: 'Err' }
    );
    fixture.detectChanges();

    expect(component.subjectName).toBe('Computer Networks');
    expect(component.isSaving).toBe(false);
    expect(component.message).toBe('Mind map loaded from database.');
    expect(consoleSpy).toHaveBeenCalled();
  });

  // Regression Scenario 4
  it('Regression 4: out-of-order saves for the same subject ignore stale older response', async () => {
    await setupComponent('DBMS');

    component.newTopicTitle = 'First Topic';
    component.addTopic();
    component.newTopicTitle = 'Second Topic';
    component.addTopic();

    const saveReqs = httpMock.match(`${mindMapsUrl}/DBMS`);
    expect(saveReqs.length).toBe(2);

    // Newer save (#2) resolves first
    saveReqs[1].flush({
      subject: 'DBMS',
      centralTopic: 'DBMS Central',
      topics: [
        { title: 'DBMS Topic 1', subtopics: ['Sub 1'] },
        { title: 'First Topic', subtopics: [] },
        { title: 'Second Topic', subtopics: [] }
      ]
    });
    fixture.detectChanges();
    expect(component.isSaving).toBe(false);
    expect(component.mindMapsBySubject['DBMS'].topics.length).toBe(3);

    // Older save (#1) resolves later with stale 2 topics
    saveReqs[0].flush({
      subject: 'DBMS',
      centralTopic: 'DBMS Central',
      topics: [
        { title: 'DBMS Topic 1', subtopics: ['Sub 1'] },
        { title: 'First Topic', subtopics: [] }
      ]
    });
    fixture.detectChanges();

    expect(component.mindMapsBySubject['DBMS'].topics.length).toBe(3);
  });

  // Regression Scenario 5
  it('Regression 5: invalid initial query param falls back to first subject with warning', async () => {
    await setupComponent('InvalidInitialSubject');

    expect(component.subjectName).toBe('Computer Networks');
    expect(component.message).toContain('InvalidInitialSubject');
    expect(component.message).toContain('Computer Networks');
    expect(navigateCalls.at(-1)?.queryParams?.['subject']).toBe(
      'Computer Networks'
    );
  });

  // Regression Scenario 6
  it('Regression 6: changing query param to invalid subject keeps active subject and avoids duplicate GET', async () => {
    await setupComponent('DBMS');

    queryParamMap$.next(convertToParamMap({ subject: 'BogusSubject' }));
    fixture.detectChanges();

    expect(component.subjectName).toBe('DBMS');
    expect(component.message).toContain('BogusSubject');
    expect(navigateCalls.at(-1)?.queryParams?.['subject']).toBe('DBMS');
    httpMock.expectNone(`${mindMapsUrl}/DBMS`);
  });

  // Regression Scenario 7
  it('Regression 7: missing query param selects first subject, syncs URL, and avoids duplicate requests', async () => {
    await setupComponent(null);

    expect(component.subjectName).toBe('Computer Networks');
    expect(navigateCalls.at(-1)?.queryParams?.['subject']).toBe(
      'Computer Networks'
    );
    expect(component.message).toBe('Mind map loaded from database.');

    queryParamMap$.next(convertToParamMap({}));
    fixture.detectChanges();
    httpMock.expectNone(`${mindMapsUrl}/Computer%20Networks`);
  });

  // Regression Scenario 8
  it('Regression 8: canonicalizes query parameter casing and loads canonical subject', async () => {
    await setupComponent('  dbms  ');

    expect(component.subjectName).toBe('DBMS');
    expect(navigateCalls.at(-1)?.queryParams?.['subject']).toBe('DBMS');
    expect(navigateCalls.at(-1)?.replaceUrl).toBe(true);

    queryParamMap$.next(convertToParamMap({ subject: 'operating systems' }));
    fixture.detectChanges();
    httpMock.expectOne(`${mindMapsUrl}/Operating%20Systems`).flush({
      subject: 'Operating Systems',
      centralTopic: 'Operating Systems',
      topics: []
    });
    fixture.detectChanges();

    expect(component.subjectName).toBe('Operating Systems');
    expect(navigateCalls.at(-1)?.queryParams?.['subject']).toBe(
      'Operating Systems'
    );
  });

  // Regression Scenario 9
  it('Regression 9: empty subject list clears subject and displays prompt', async () => {
    await setupComponent('DBMS', [], false);

    expect(component.subjectName).toBe('');
    expect(component.isLoading).toBe(false);
    expect(component.isSaving).toBe(false);
    expect(component.message).toBe(
      'No subjects available. Add a subject first.'
    );
    httpMock.expectNone(`${mindMapsUrl}/DBMS`);
  });
});
