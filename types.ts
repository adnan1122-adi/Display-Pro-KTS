
export enum EmergencyStatus {
  NONE = 'NONE',
  LOCKDOWN = 'LOCKDOWN',
  EVACUATION = 'EVACUATION',
  SHELTER = 'SHELTER',
  CLEAR = 'CLEAR'
}

export type ScreenTheme = 'minimal' | 'modern' | 'exam' | 'assembly' | 'dark';

export interface ScheduleItem {
  id: string;
  time: string;
  activity: string;
  duration: string;
  type: 'class' | 'break' | 'event';
  day?: string;
  teacher?: string;
  period?: string;
  room?: string;
}

export interface ScreenData {
  id: string;
  name: string;
  group: string;
  lastSync: string;
  status: 'online' | 'offline' | 'stopped' | 'archived';
  battery?: number;
  theme: ScreenTheme;
  currentContent: string;
}

export interface Announcement {
  id: string;
  title: string;
  content: string;
  date: string;
  priority: 'low' | 'medium' | 'high';
  type: 'general' | 'substitution' | 'achievement';
}

export interface BellSound {
  id: string;
  name: string;
  url: string;
  path: string;
}

export interface GlobalConfig {
  emergency: EmergencyStatus;
  assemblyMode: boolean;
  bellSchedule: { time: string; label: string; active: boolean }[];
  prayerTimes: { [key: string]: string };
  examCountdown: { title: string; date: string } | null;
  sessionCountdownMinutes: number;
  bellSoundUrl?: string;
  availableBellSounds?: BellSound[];
  bellDurationSeconds?: number;
}

export interface AttendanceStats {
  present: number;
  absent: number;
  late: number;
  total: number;
}

export interface SchoolEvent {
  id: string;
  title: string;
  date: string;
  location: string;
  type: 'academic' | 'sports' | 'cultural' | 'other';
}
