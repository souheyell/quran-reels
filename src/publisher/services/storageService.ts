import type { Reel, Batch, FacebookPage, YouTubeChannel, TikTokAccount, ActivityLog, ScheduleEvent } from '../types';
import { 
  INITIAL_REELS, 
  INITIAL_BATCHES, 
  INITIAL_FACEBOOK_PAGES, 
  INITIAL_YOUTUBE_CHANNELS,
  INITIAL_ACTIVITY_LOGS, 
  INITIAL_SCHEDULE_EVENTS 
} from '../data/mockData';

const CURRENT_STORAGE_KEY = 'REELS_BULK_QURAN_STATE_V8_CUSTOM_CHANNELS';
const LEGACY_STORAGE_KEYS = [
  'REELS_BULK_QURAN_STATE_V1',
  'REELS_BULK_QURAN_STATE_V2_LIVE',
  'REELS_BULK_QURAN_STATE_V3_AJR_ONLY',
  'REELS_BULK_QURAN_STATE_V4_AJR_ONLY',
  'REELS_BULK_QURAN_STATE_V5_LIVE_PAGE_TOKEN',
  'REELS_BULK_QURAN_STATE_V6_EXTENDED_TOKEN',
  'REELS_BULK_QURAN_STATE_V7_MULTI_PAGES'
];

// Dummy page IDs to strip completely
const DUMMY_PAGE_IDS = new Set([
  'fb-page-109823471829301',
  'fb-page-204859182746193',
  'fb-page-305928174829104',
  'fb-page-409182736192830'
]);

export interface PersistedStudioState {
  reels: Reel[];
  batches: Batch[];
  pages: FacebookPage[];
  youtubeChannels: YouTubeChannel[];
  tiktokAccounts: TikTokAccount[];
  activityLogs: ActivityLog[];
  scheduleEvents: ScheduleEvent[];
  lastSavedAt: string;
}

export const loadStudioState = (): PersistedStudioState => {
  try {
    // Check for V8 state
    let raw = localStorage.getItem(CURRENT_STORAGE_KEY);
    
    // If V8 not found, try migrating from V7
    if (!raw) {
      const v7Raw = localStorage.getItem('REELS_BULK_QURAN_STATE_V7_MULTI_PAGES');
      if (v7Raw) {
        raw = v7Raw;
      }
    }

    // Purge legacy storage keys
    LEGACY_STORAGE_KEYS.forEach((key) => {
      try {
        localStorage.removeItem(key);
      } catch (_) {}
    });

    if (!raw) {
      const freshState: PersistedStudioState = {
        reels: INITIAL_REELS,
        batches: INITIAL_BATCHES,
        pages: INITIAL_FACEBOOK_PAGES,
        youtubeChannels: INITIAL_YOUTUBE_CHANNELS,
        tiktokAccounts: [],
        activityLogs: INITIAL_ACTIVITY_LOGS,
        scheduleEvents: INITIAL_SCHEDULE_EVENTS,
        lastSavedAt: new Date().toISOString(),
      };
      saveStudioState(freshState);
      return freshState;
    }

    const parsed = JSON.parse(raw) as Partial<PersistedStudioState>;

    // Filter out dummy pages
    const rawPages = Array.isArray(parsed.pages) ? parsed.pages : [];
    const cleanPages = rawPages.filter(
      (p) => !DUMMY_PAGE_IDS.has(p.id) && !p.id.includes('1217') && !p.id.includes('2052')
    );

    const cleanYouTube = Array.isArray(parsed.youtubeChannels) ? parsed.youtubeChannels : [];
    const cleanTikTok = Array.isArray(parsed.tiktokAccounts) ? parsed.tiktokAccounts : [];

    const loadedState: PersistedStudioState = {
      reels: Array.isArray(parsed.reels) ? parsed.reels : INITIAL_REELS,
      batches: Array.isArray(parsed.batches) ? parsed.batches : INITIAL_BATCHES,
      pages: cleanPages,
      youtubeChannels: cleanYouTube,
      tiktokAccounts: cleanTikTok,
      activityLogs: Array.isArray(parsed.activityLogs) ? parsed.activityLogs : INITIAL_ACTIVITY_LOGS,
      scheduleEvents: Array.isArray(parsed.scheduleEvents) ? parsed.scheduleEvents : INITIAL_SCHEDULE_EVENTS,
      lastSavedAt: parsed.lastSavedAt || new Date().toISOString(),
    };

    saveStudioState(loadedState);
    return loadedState;
  } catch (err) {
    console.warn('Failed to load state from localStorage, resetting to defaults:', err);
    return {
      reels: INITIAL_REELS,
      batches: INITIAL_BATCHES,
      pages: [],
      youtubeChannels: [],
      tiktokAccounts: [],
      activityLogs: INITIAL_ACTIVITY_LOGS,
      scheduleEvents: INITIAL_SCHEDULE_EVENTS,
      lastSavedAt: new Date().toISOString(),
    };
  }
};

export const saveStudioState = (state: Omit<PersistedStudioState, 'lastSavedAt'>): void => {
  try {
    // Sanitize reels to avoid localStorage QuotaExceededError (strip in-memory File/Blob references)
    const sanitizedReels = (state.reels || []).map((r) => {
      const { videoFile, ...rest } = r;
      return rest;
    });

    const payload: PersistedStudioState = {
      ...state,
      reels: sanitizedReels as Reel[],
      youtubeChannels: state.youtubeChannels || [],
      tiktokAccounts: state.tiktokAccounts || [],
      lastSavedAt: new Date().toISOString(),
    };
    localStorage.setItem(CURRENT_STORAGE_KEY, JSON.stringify(payload));
  } catch (err) {
    console.error('Failed to save ReelsBulkQuran state to localStorage:', err);
  }
};

export const clearStudioStorage = (): PersistedStudioState => {
  try {
    localStorage.removeItem(CURRENT_STORAGE_KEY);
    LEGACY_STORAGE_KEYS.forEach((key) => localStorage.removeItem(key));
  } catch (err) {
    console.error('Failed to clear storage:', err);
  }
  return {
    reels: INITIAL_REELS,
    batches: INITIAL_BATCHES,
    pages: [],
    youtubeChannels: [],
    tiktokAccounts: [],
    activityLogs: INITIAL_ACTIVITY_LOGS,
    scheduleEvents: INITIAL_SCHEDULE_EVENTS,
    lastSavedAt: new Date().toISOString(),
  };
};
