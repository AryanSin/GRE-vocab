export type RatingStatus = 'G' | 'R' | 'W';

export interface Word {
  id: number;
  groupId: number;
  groupNumber: number;
  title: string;
  slug: string;
  pronunciationUrl: string | null;
  tooltip: string | null;
  descriptionHtml: string;
  orderIndex: number;
  definitionCount?: number;
  notes?: string;
}

export interface Group {
  id: number;
  groupNumber: number;
  title: string;
  slug: string;
  testUrl: string | null;
  words?: Word[];
}

export interface WordReview {
  id?: number;
  wordId: number;
  dayNumber: number;
  status: RatingStatus;
  bookmarked: boolean;
  reviewCount: number;
  updatedAt?: string;
}

export interface DayStats {
  dayNumber: number;
  totalWords: number;
  known: number;
  toReview: number;
  left: number;
  graded: number;
  gradedPercentage: number;
}

export interface UserSettings {
  id?: number;
  currentDay: number;
  filterShow: 'all' | 'ungraded' | 'red' | 'green' | 'bookmarked';
  filterOrder: 'default' | 'alpha' | 'alpha-desc' | 'shuffle';
  closeDefOnNav: boolean;
  centerDef: boolean;
  showPrevColor: boolean;
  autoAdvance: boolean;
  updatedAt?: string;
}

export interface ActiveWordView extends Word {
  status: RatingStatus;
  prevDayStatus?: RatingStatus;
  bookmarked: boolean;
  reviewCount: number;
}

export interface DayGroupData {
  group: Group;
  words: ActiveWordView[];
}

export interface DayApiResponse {
  dayNumber: number;
  totalGroups: number;
  stats: DayStats;
  groups: DayGroupData[];
  settings: UserSettings;
}

