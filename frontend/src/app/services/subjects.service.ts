import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../environments/environment';

export interface Subject {
  _id: string;
  name: string;
  normalizedName: string;
  createdAt?: string;
  updatedAt?: string;
}

@Injectable({
  providedIn: 'root'
})
export class SubjectsService {
  private readonly http = inject(HttpClient);
  private readonly apiUrl = `${environment.apiUrl}/subjects`;

  getSubjects(): Observable<Subject[]> {
    return this.http.get<Subject[]>(this.apiUrl);
  }

  createSubject(name: string): Observable<Subject> {
    return this.http.post<Subject>(this.apiUrl, { name });
  }

  updateSubject(id: string, name: string): Observable<Subject> {
    return this.http.put<Subject>(`${this.apiUrl}/${id}`, { name });
  }

  deleteSubject(id: string): Observable<{ message: string }> {
    return this.http.delete<{ message: string }>(`${this.apiUrl}/${id}`);
  }

  normalizeSubjectName(name: string | null | undefined): string {
    return typeof name === 'string' ? name.trim().toLowerCase() : '';
  }

  subjectsMatch(
    first: string | null | undefined,
    second: string | null | undefined
  ): boolean {
    const a = this.normalizeSubjectName(first);
    const b = this.normalizeSubjectName(second);
    return a.length > 0 && a === b;
  }

  findMatchingSubjectName(
    subjects: string[],
    rawName: string | null | undefined
  ): string | null {
    const normalized = this.normalizeSubjectName(rawName);
    if (!normalized) {
      return null;
    }

    return (
      subjects.find(
        (subject) => this.normalizeSubjectName(subject) === normalized
      ) ?? null
    );
  }
}
