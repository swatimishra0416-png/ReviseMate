
import { CommonModule } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import {
  ChangeDetectorRef,
  Component,
  DestroyRef,
  OnInit,
  inject
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { Subscription } from 'rxjs';

import {
  MindMapService,
  SubjectMindMap
} from '../services/mind-map.service';
import { SubjectsService } from '../services/subjects.service';

@Component({
  selector: 'app-mind-map',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './mind-map.html',
  styleUrl: './mind-map.css'
})
export class MindMap implements OnInit {
  private readonly destroyRef = inject(DestroyRef);

  subjectName = '';
  subjects: string[] = [];

  isLoadingSubjects = true;
  private subjectsLoaded = false;
  private activeLoadSub: Subscription | null = null;
  private loadRequestId = 0;
  private saveRequestIds: Record<string, number> = {};
  private pendingSavesBySubject: Record<string, boolean> = {};

  expandedTopics: string[] = [];

  newTopicTitle = '';
  newSubtopicTitle = '';
  selectedTopicTitle = '';

  message = '';
  isLoading = true;
  isSaving = false;

  // Preserve the existing sample maps for the original subjects.
  mindMapsBySubject: { [subject: string]: SubjectMindMap } = {
    'Computer Networks': {
      subject: 'Computer Networks',
      centralTopic: 'Computer Networks',
      topics: [
        {
          title: 'Transport Layer',
          subtopics: ['TCP', 'UDP', 'Ports']
        },
        {
          title: 'Application Layer',
          subtopics: ['HTTP', 'DNS', 'FTP']
        },
        {
          title: 'Network Layer',
          subtopics: ['IP Addressing', 'Routing', 'Packets']
        },
        {
          title: 'Data Link Layer',
          subtopics: ['MAC Address', 'Ethernet', 'Framing']
        }
      ]
    },

    'DBMS': {
      subject: 'DBMS',
      centralTopic: 'Database Management System',
      topics: [
        {
          title: 'Keys',
          subtopics: ['Primary Key', 'Foreign Key', 'Candidate Key']
        },
        {
          title: 'Normalization',
          subtopics: ['1NF', '2NF', '3NF']
        },
        {
          title: 'SQL',
          subtopics: ['SELECT', 'INSERT', 'UPDATE']
        },
        {
          title: 'Transactions',
          subtopics: [
            'Atomicity',
            'Consistency',
            'Isolation',
            'Durability'
          ]
        }
      ]
    },

    'Operating Systems': {
      subject: 'Operating Systems',
      centralTopic: 'Operating Systems',
      topics: [
        {
          title: 'Processes',
          subtopics: ['Process States', 'PCB', 'Context Switching']
        },
        {
          title: 'Scheduling',
          subtopics: ['FCFS', 'SJF', 'Round Robin']
        },
        {
          title: 'Memory Management',
          subtopics: ['Paging', 'Segmentation', 'Virtual Memory']
        },
        {
          title: 'Deadlocks',
          subtopics: [
            'Mutual Exclusion',
            'Hold and Wait',
            'Circular Wait'
          ]
        }
      ]
    },

    'Data Structures': {
      subject: 'Data Structures',
      centralTopic: 'Data Structures and Algorithms',
      topics: [
        {
          title: 'Linear Structures',
          subtopics: ['Arrays', 'Linked Lists', 'Stacks', 'Queues']
        },
        {
          title: 'Non-linear Structures',
          subtopics: ['Trees', 'Graphs']
        },
        {
          title: 'Searching',
          subtopics: ['Linear Search', 'Binary Search']
        },
        {
          title: 'Sorting',
          subtopics: ['Bubble Sort', 'Merge Sort', 'Quick Sort']
        }
      ]
    }
  };

  constructor(
    private route: ActivatedRoute,
    private router: Router,
    private mindMapService: MindMapService,
    private subjectsService: SubjectsService,
    private cdr: ChangeDetectorRef
  ) {}

  ngOnInit(): void {
    // Load available subjects first.
    this.loadSubjects();

    // Respond to subject changes in the URL.
    this.route.queryParamMap
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(params => {
        if (!this.subjectsLoaded) {
          return;
        }

        this.applyQuerySubject(params.get('subject'));
        this.cdr.detectChanges();
      });
  }

  loadSubjects(): void {
    this.isLoadingSubjects = true;
    this.message = '';

    this.subjectsService.getSubjects()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: data => {
          this.subjects = data.map(subject => subject.name);
          this.subjectsLoaded = true;
          this.isLoadingSubjects = false;

          this.applyQuerySubject(
            this.route.snapshot.queryParamMap.get('subject')
          );

          this.cdr.detectChanges();
        },
        error: error => {
          console.error('Error loading subjects:', error);
          this.isLoadingSubjects = false;
          this.isLoading = false;
          this.message =
            'Could not load subjects. Check that your backend is running.';
          this.cdr.detectChanges();
        }
      });
  }

  private applyQuerySubject(requestedSubject: string | null): void {
    if (this.subjects.length === 0) {
      this.activeLoadSub?.unsubscribe();
      this.loadRequestId++;
      this.subjectName = '';
      this.isLoading = false;
      this.isSaving = false;
      this.resetTopicSelection();
      this.message = 'No subjects available. Add a subject first.';
      return;
    }

    const trimmedRequested = requestedSubject?.trim() || '';
    const matchedSubject = this.subjectsService.findMatchingSubjectName(
      this.subjects,
      trimmedRequested
    );

    let targetSubject: string;
    let noticeMessage: string | undefined;

    if (matchedSubject) {
      targetSubject = matchedSubject;
    } else {
      targetSubject = this.subjectName || this.subjects[0];
      if (trimmedRequested) {
        noticeMessage = `Subject "${trimmedRequested}" was not found. Showing "${targetSubject}".`;
      }
    }

    const subjectChanged = targetSubject !== this.subjectName;
    if (subjectChanged) {
      this.subjectName = targetSubject;
      this.isSaving = Boolean(this.pendingSavesBySubject[targetSubject]);
      this.resetTopicSelection();
    }

    if (requestedSubject !== targetSubject) {
      this.router.navigate([], {
        relativeTo: this.route,
        queryParams: { subject: targetSubject },
        queryParamsHandling: 'merge',
        replaceUrl: true
      });
    }

    if (subjectChanged) {
      this.loadMindMap(noticeMessage);
    } else if (noticeMessage) {
      this.message = noticeMessage;
    }
  }

  private resetTopicSelection(): void {
    this.expandedTopics = [];
    this.selectedTopicTitle = '';
    this.newTopicTitle = '';
    this.newSubtopicTitle = '';
  }

  changeSubject(subject: string): void {
    const matchedSubject = this.subjectsService.findMatchingSubjectName(
      this.subjects,
      subject
    );
    if (!matchedSubject || matchedSubject === this.subjectName) {
      return;
    }

    this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { subject: matchedSubject },
      queryParamsHandling: 'merge'
    });
  }

  get currentMindMap(): SubjectMindMap | undefined {
    return this.mindMapsBySubject[this.subjectName];
  }

  // Load the saved map, or initialize a map for this subject.
  loadMindMap(noticeMessage?: string): void {
    const targetSubject = this.subjectName;
    if (!targetSubject) {
      this.isLoading = false;
      return;
    }

    this.activeLoadSub?.unsubscribe();
    const requestId = ++this.loadRequestId;

    this.isLoading = true;
    this.isSaving = Boolean(this.pendingSavesBySubject[targetSubject]);
    this.message = noticeMessage || '';

    this.activeLoadSub = this.mindMapService
      .getMindMap(targetSubject)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: savedMap => {
          if (
            requestId !== this.loadRequestId ||
            this.subjectName !== targetSubject
          ) {
            return;
          }

          this.mindMapsBySubject[targetSubject] = {
            subject: savedMap.subject,
            centralTopic: savedMap.centralTopic,
            topics: savedMap.topics.map(topic => ({
              title: topic.title,
              subtopics: [...topic.subtopics]
            }))
          };

          this.message = noticeMessage || 'Mind map loaded from database.';
          this.finishLoading();
        },
        error: (error: HttpErrorResponse) => {
          if (
            requestId !== this.loadRequestId ||
            this.subjectName !== targetSubject
          ) {
            return;
          }

          if (error.status === 404) {
            // Preserve original sample maps. New subjects start with an empty map.
            if (!this.mindMapsBySubject[targetSubject]) {
              this.mindMapsBySubject[targetSubject] = {
                subject: targetSubject,
                centralTopic: targetSubject,
                topics: []
              };
            }

            this.saveCurrentMindMap(
              true,
              targetSubject,
              requestId,
              noticeMessage
            );
            return;
          }

          console.error('Error loading mind map:', error);
          this.message =
            'Could not connect to the Mind Maps API. Check your backend.';
          this.finishLoading();
        }
      });
  }

  private finishLoading(): void {
    this.isLoading = false;
    this.cdr.detectChanges();
  }

  // Save the current subject's map to MongoDB.
  private saveCurrentMindMap(
    isInitialSave = false,
    targetSubject = this.subjectName,
    requestId = this.loadRequestId,
    noticeMessage?: string
  ): void {
    const mindMap = this.mindMapsBySubject[targetSubject];

    if (!mindMap) {
      if (this.subjectName === targetSubject) {
        this.isSaving = false;
        this.finishLoading();
      }
      return;
    }

    const saveId = (this.saveRequestIds[targetSubject] =
      (this.saveRequestIds[targetSubject] || 0) + 1);
    this.pendingSavesBySubject[targetSubject] = true;

    if (this.subjectName === targetSubject) {
      this.isSaving = true;
    }

    this.mindMapService
      .saveMindMap(targetSubject, {
        centralTopic: mindMap.centralTopic,
        topics: mindMap.topics
      })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: savedMap => {
          if (saveId !== this.saveRequestIds[targetSubject]) {
            return;
          }

          this.pendingSavesBySubject[targetSubject] = false;
          this.mindMapsBySubject[targetSubject] = {
            subject: savedMap.subject,
            centralTopic: savedMap.centralTopic,
            topics: savedMap.topics.map(topic => ({
              title: topic.title,
              subtopics: [...topic.subtopics]
            }))
          };

          if (
            this.subjectName !== targetSubject ||
            (isInitialSave && requestId !== this.loadRequestId)
          ) {
            return;
          }

          this.isSaving = false;

          if (isInitialSave) {
            this.message = noticeMessage || 'Mind map saved to database.';
            this.isLoading = false;
          } else {
            this.message = 'Changes saved to database.';
          }

          this.cdr.detectChanges();
        },
        error: error => {
          console.error('Error saving mind map:', error);

          if (saveId !== this.saveRequestIds[targetSubject]) {
            return;
          }

          this.pendingSavesBySubject[targetSubject] = false;

          if (
            this.subjectName !== targetSubject ||
            (isInitialSave && requestId !== this.loadRequestId)
          ) {
            return;
          }

          this.isSaving = false;
          this.message =
            'Could not save changes. Please check your backend connection.';

          if (isInitialSave) {
            this.isLoading = false;
          }

          this.cdr.detectChanges();
        }
      });
  }

  toggleTopic(topicTitle: string): void {
    if (this.expandedTopics.includes(topicTitle)) {
      this.expandedTopics = this.expandedTopics.filter(
        topic => topic !== topicTitle
      );
    } else {
      this.expandedTopics = [...this.expandedTopics, topicTitle];
    }
  }

  expandAll(): void {
    this.expandedTopics =
      this.currentMindMap?.topics.map(topic => topic.title) || [];
  }

  collapseAll(): void {
    this.expandedTopics = [];
  }

  addTopic(): void {
    const title = this.newTopicTitle.trim();
    const mindMap = this.currentMindMap;

    if (!mindMap || !title) {
      this.message = 'Please enter a topic name.';
      return;
    }

    if (title.length > 100) {
      this.message = 'Topic names cannot exceed 100 characters.';
      return;
    }

    const exists = mindMap.topics.some(
      topic => topic.title.toLowerCase() === title.toLowerCase()
    );

    if (exists) {
      this.message = 'This topic already exists.';
      return;
    }

    mindMap.topics.push({
      title,
      subtopics: []
    });

    this.newTopicTitle = '';
    this.message = '';
    this.saveCurrentMindMap();
  }

  selectTopic(topicTitle: string): void {
    this.selectedTopicTitle = topicTitle;
    this.message = '';
  }

  addSubtopic(): void {
    const title = this.newSubtopicTitle.trim();
    const mindMap = this.currentMindMap;

    if (!mindMap || !title || !this.selectedTopicTitle) {
      this.message = 'Enter a subtopic and select its parent topic.';
      return;
    }

    if (title.length > 150) {
      this.message = 'Subtopic names cannot exceed 150 characters.';
      return;
    }

    const topic = mindMap.topics.find(
      item => item.title === this.selectedTopicTitle
    );

    if (!topic) {
      this.message = 'Please select a valid topic.';
      return;
    }

    const exists = topic.subtopics.some(
      item => item.toLowerCase() === title.toLowerCase()
    );

    if (exists) {
      this.message = 'This subtopic already exists in that topic.';
      return;
    }

    topic.subtopics.push(title);

    this.expandedTopics = [
      ...new Set([...this.expandedTopics, topic.title])
    ];

    this.newSubtopicTitle = '';
    this.message = '';
    this.saveCurrentMindMap();
  }

  deleteTopic(topicTitle: string): void {
    const mindMap = this.currentMindMap;

    if (!mindMap) {
      return;
    }

    mindMap.topics = mindMap.topics.filter(
      topic => topic.title !== topicTitle
    );

    this.expandedTopics = this.expandedTopics.filter(
      topic => topic !== topicTitle
    );

    if (this.selectedTopicTitle === topicTitle) {
      this.selectedTopicTitle = '';
    }

    this.message = '';
    this.saveCurrentMindMap();
  }

  deleteSubtopic(
    topicTitle: string,
    subtopicTitle: string
  ): void {
    const topic = this.currentMindMap?.topics.find(
      item => item.title === topicTitle
    );

    if (!topic) {
      return;
    }

    topic.subtopics = topic.subtopics.filter(
      item => item !== subtopicTitle
    );

    this.message = '';
    this.saveCurrentMindMap();
  }
}
