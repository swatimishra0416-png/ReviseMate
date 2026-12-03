import { ComponentFixture, TestBed } from '@angular/core/testing';
import {
  ActivatedRoute,
  convertToParamMap,
  provideRouter,
  Router
} from '@angular/router';
import { BehaviorSubject } from 'rxjs';
import { vi } from 'vitest';
import { Revision } from './revision';

describe('Revision', () => {
  let component: Revision;
  let fixture: ComponentFixture<Revision>;
  let router: Router;
  let paramMap$: BehaviorSubject<ReturnType<typeof convertToParamMap>>;

  beforeEach(async () => {
    paramMap$ = new BehaviorSubject(
      convertToParamMap({ subject: 'Computer Networks' })
    );

    await TestBed.configureTestingModule({
      imports: [Revision],
      providers: [
        provideRouter([]),
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: {
              get paramMap() {
                return paramMap$.value;
              }
            },
            paramMap: paramMap$.asObservable()
          }
        }
      ]
    }).compileComponents();

    fixture = TestBed.createComponent(Revision);
    component = fixture.componentInstance;
    router = TestBed.inject(Router);
    fixture.detectChanges();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('should initialize with the route subject and display its heading', () => {
    expect(component.subjectName).toBe('Computer Networks');
    expect(fixture.nativeElement.querySelector('h1')?.textContent).toContain(
      'Revision: Computer Networks'
    );
  });

  it('should update subjectName and reset selection and progress when route paramMap changes', () => {
    component.selectOption('Revision Notes');
    component.startQuickRevision();
    component.toggleTopic('TCP is a connection-oriented transport protocol.');

    component.selectOption('Flashcards');
    component.startQuickRevision();
    component.nextFlashcard();
    component.flipFlashcard();

    expect(component.selectedOption).toBe('Flashcards');
    expect(component.showRevisionContent).toBe(true);
    expect(component.completedTopics.length).toBe(1);
    expect(component.currentFlashcardIndex).toBe(1);
    expect(component.showFlashcardAnswer).toBe(true);

    paramMap$.next(convertToParamMap({ subject: 'DBMS' }));
    fixture.detectChanges();

    expect(component.subjectName).toBe('DBMS');
    expect(component.selectedOption).toBe('');
    expect(component.showRevisionContent).toBe(false);
    expect(component.completedTopics).toEqual([]);
    expect(component.currentFlashcardIndex).toBe(0);
    expect(component.showFlashcardAnswer).toBe(false);
    expect(fixture.nativeElement.querySelector('h1')?.textContent).toContain(
      'Revision: DBMS'
    );
  });

  it('should navigate to Quiz and Mind Maps when those revision methods are started', () => {
    const navigateSpy = vi
      .spyOn(router, 'navigate')
      .mockResolvedValue(true);

    component.selectOption('Quiz');
    component.startQuickRevision();
    expect(navigateSpy).toHaveBeenCalledWith(['/quiz', 'Computer Networks']);

    component.selectOption('Mind Maps');
    component.startQuickRevision();
    expect(navigateSpy).toHaveBeenCalledWith(['/mind-map'], {
      queryParams: { subject: 'Computer Networks' }
    });
  });

  it('should track checklist revision progress and reset it cleanly', () => {
    component.selectOption('Revision Notes');
    component.startQuickRevision();
    fixture.detectChanges();

    expect(component.progressPercentage).toBe(0);

    const points = component.revisionContent['Computer Networks'];
    component.toggleTopic(points[0]);
    expect(component.progressPercentage).toBe(33);

    component.toggleTopic(points[1]);
    expect(component.progressPercentage).toBe(67);

    component.toggleTopic(points[1]);
    expect(component.progressPercentage).toBe(33);

    component.resetProgress();
    expect(component.completedTopics).toEqual([]);
    expect(component.progressPercentage).toBe(0);
  });

  it('should support flashcard flipping and bounded navigation', () => {
    component.selectOption('Flashcards');
    component.startQuickRevision();
    fixture.detectChanges();

    expect(component.currentFlashcards.length).toBe(3);
    expect(component.currentFlashcardIndex).toBe(0);
    expect(component.showFlashcardAnswer).toBe(false);

    component.flipFlashcard();
    expect(component.showFlashcardAnswer).toBe(true);

    component.previousFlashcard();
    expect(component.currentFlashcardIndex).toBe(0);

    component.nextFlashcard();
    expect(component.currentFlashcardIndex).toBe(1);
    expect(component.showFlashcardAnswer).toBe(false);

    component.nextFlashcard();
    component.nextFlashcard();
    expect(component.currentFlashcardIndex).toBe(2);

    component.previousFlashcard();
    expect(component.currentFlashcardIndex).toBe(1);
  });

  it('should show fallback messages for subjects without hardcoded revision content', () => {
    paramMap$.next(convertToParamMap({ subject: 'Economics' }));
    fixture.detectChanges();

    expect(component.progressPercentage).toBe(0);

    const cards = Array.from(
      fixture.nativeElement.querySelectorAll('.revision-card')
    ) as HTMLElement[];
    const startButton = fixture.nativeElement.querySelector(
      '.revision-container > button'
    ) as HTMLButtonElement;

    cards[0].click();
    fixture.detectChanges();
    startButton.click();
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain(
      'Revision content for this subject is coming soon.'
    );

    cards[2].click();
    fixture.detectChanges();
    startButton.click();
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain(
      'No flashcards are available for Economics yet.'
    );
  });
});
