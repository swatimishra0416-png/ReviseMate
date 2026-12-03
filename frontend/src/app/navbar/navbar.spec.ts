import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Navbar } from './navbar';

describe('Navbar', () => {
  let component: Navbar;
  let fixture: ComponentFixture<Navbar>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [Navbar],
      providers: [provideRouter([])]
    }).compileComponents();

    fixture = TestBed.createComponent(Navbar);
    component = fixture.componentInstance;
    fixture.detectChanges();
    await fixture.whenStable();
  });

  it('should create the navbar and display the ReviseMate title', () => {
    expect(component).toBeTruthy();
    const heading = fixture.nativeElement.querySelector('nav h2');
    expect(heading?.textContent?.trim()).toBe('ReviseMate');
  });

  it('should render all expected navigation links', () => {
    const links = Array.from(
      fixture.nativeElement.querySelectorAll('nav a')
    ) as HTMLAnchorElement[];

    const linkData = links.map((link) => ({
      text: link.textContent?.trim(),
      href: link.getAttribute('href')
    }));

    expect(linkData).toEqual([
      { text: 'Dashboard', href: '/dashboard' },
      { text: 'Subjects', href: '/subjects' },
      { text: 'Notes', href: '/notes' },
      { text: 'Mind Maps', href: '/mind-map' },
      { text: 'Flashcards', href: '/flashcards' },
      { text: 'Quiz', href: '/quiz' }
    ]);
  });
});
