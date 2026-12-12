import type { Reel, FacebookPage, YouTubeChannel, Batch, ActivityLog, ScheduleEvent } from '../types';

export const USER_META_CONFIG = {
  appId: (import.meta.env?.VITE_META_APP_ID as string) || 'YOUR_META_APP_ID',
  userAccessToken: (import.meta.env?.VITE_META_USER_ACCESS_TOKEN as string) || '',
};

export const INITIAL_FACEBOOK_PAGES: FacebookPage[] = [];

export const INITIAL_YOUTUBE_CHANNELS: YouTubeChannel[] = [];

export const INITIAL_TIKTOK_ACCOUNTS: any[] = [];

export const INITIAL_BATCHES: Batch[] = [];

export const INITIAL_REELS: Reel[] = [];

export const INITIAL_ACTIVITY_LOGS: ActivityLog[] = [
  {
    id: 'act-meta-live-1',
    reelId: 'init',
    reelTitle: 'Studio Initialized',
    surahName: 'System',
    pageName: 'Social Channels Hub',
    actionType: 'VALIDATED',
    timestamp: 'Just now',
    message: 'Islamic Reels Bulk Publisher Studio initialized and ready for video scheduling & publishing.',
    isError: false,
  }
];

export const INITIAL_SCHEDULE_EVENTS: ScheduleEvent[] = [];
