import React, { useState } from 'react';
import { X, Lock } from 'lucide-react';
import { useStudio } from '../../context/StudioContext';
import { Button } from '../shared';
import { getYouTubeAccessToken } from '../../services/youtubeApi';

const YouTubeIcon: React.FC<{ className?: string }> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" fill="currentColor" className={className}>
    <path d="M23.498 6.186a3.016 3.016 0 0 0-2.122-2.136C19.505 3.545 12 3.545 12 3.545s-7.505 0-9.377.505A3.017 3.017 0 0 0 .502 6.186C0 8.07 0 12 0 12s0 3.93.502 5.814a3.016 3.016 0 0 0 2.122 2.136c1.871.505 9.376.505 9.376.505s7.505 0 9.377-.505a3.015 3.015 0 0 0 2.122-2.136C24 15.93 24 12 24 12s0-3.93-.502-5.814zM9.545 15.568V8.432L15.818 12l-6.273 3.568z"/>
  </svg>
);

interface AddYouTubeChannelModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const AddYouTubeChannelModal: React.FC<AddYouTubeChannelModalProps> = ({
  isOpen,
  onClose,
}) => {
  const { addYouTubeChannel, showToast } = useStudio();
  const [title, setTitle] = useState('');
  const [handle, setHandle] = useState('');
  const [subscriberCount, setSubscriberCount] = useState<number>(0);
  const [privacyDefault, setPrivacyDefault] = useState<'public' | 'unlisted' | 'private'>('public');
  const [accessToken, setAccessToken] = useState(() => getYouTubeAccessToken());
  const [avatarUrl, setAvatarUrl] = useState('');

  if (!isOpen) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      showToast('Please enter a YouTube Channel name / title', 'warning');
      return;
    }

    const cleanHandle = handle.trim().startsWith('@') 
      ? handle.trim() 
      : handle.trim() 
        ? `@${handle.trim()}` 
        : `@${title.trim().toLowerCase().replace(/[^a-z0-9]/g, '_')}`;

    const defaultAvatar = 'https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe?w=150&auto=format&fit=crop&q=80';

    addYouTubeChannel({
      title: title.trim(),
      handle: cleanHandle,
      customUrl: `https://youtube.com/${cleanHandle}`,
      subscriberCount: Number(subscriberCount) || 0,
      privacyDefault,
      accessToken: accessToken.trim(),
      avatarUrl: avatarUrl.trim() || defaultAvatar,
      status: 'CONNECTED',
    });

    setTitle('');
    setHandle('');
    setSubscriberCount(0);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85 backdrop-blur-md animate-in fade-in duration-200 overflow-y-auto">
      <div className="glass-panel-elevated bg-[#051424]/95 border-white/15 rounded-3xl p-6 md:p-8 max-w-lg w-full shadow-obsidian-modal border ring-1 ring-red-500/20 space-y-5 my-8">
        {/* Header */}
        <div className="flex items-center justify-between pb-4 border-b border-white/10">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-red-600 text-white font-bold flex items-center justify-center shadow-lg shadow-red-600/30">
              <YouTubeIcon className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-serif font-bold text-white text-base">
                Add YouTube Shorts Channel
              </h3>
              <p className="text-xs font-mono text-on-surface-variant">
                Google Data API v3 · Shorts Video Publishing
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            className="p-2 text-on-surface-variant hover:text-white rounded-lg transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-mono text-on-surface-variant mb-1 uppercase font-bold">
              Channel Name / Title <span className="text-red-400">*</span>
            </label>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Quran Shorts Daily"
              className="w-full bg-black/50 border border-white/15 focus:border-red-500 text-white rounded-xl px-4 py-2.5 outline-none font-mono text-sm"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-mono text-on-surface-variant mb-1 uppercase font-bold">
                Handle or Vanity URL
              </label>
              <input
                type="text"
                value={handle}
                onChange={(e) => setHandle(e.target.value)}
                placeholder="@QuranShortsDaily"
                className="w-full bg-black/50 border border-white/15 focus:border-red-500 text-white rounded-xl px-4 py-2.5 outline-none font-mono text-xs"
              />
            </div>

            <div>
              <label className="block text-xs font-mono text-on-surface-variant mb-1 uppercase font-bold">
                Subscribers Count (Optional)
              </label>
              <input
                type="number"
                min={0}
                value={subscriberCount || ''}
                onChange={(e) => setSubscriberCount(Number(e.target.value))}
                placeholder="e.g. 15000"
                className="w-full bg-black/50 border border-white/15 focus:border-red-500 text-white rounded-xl px-4 py-2.5 outline-none font-mono text-xs"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-mono text-on-surface-variant mb-1 uppercase font-bold">
                Default Upload Visibility
              </label>
              <select
                value={privacyDefault}
                onChange={(e) => setPrivacyDefault(e.target.value as any)}
                className="w-full bg-black/50 border border-white/15 focus:border-red-500 text-white rounded-xl px-4 py-2.5 outline-none font-mono text-xs"
              >
                <option value="public">Public (Instant Live)</option>
                <option value="unlisted">Unlisted (Review Link)</option>
                <option value="private">Private (Draft)</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-mono text-on-surface-variant mb-1 uppercase font-bold">
                Channel Avatar / Logo URL
              </label>
              <input
                type="url"
                value={avatarUrl}
                onChange={(e) => setAvatarUrl(e.target.value)}
                placeholder="https://... (Optional)"
                className="w-full bg-black/50 border border-white/15 focus:border-red-500 text-white rounded-xl px-4 py-2.5 outline-none font-mono text-xs"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-mono text-on-surface-variant mb-1 uppercase font-bold">
              OAuth Access Token (Optional)
            </label>
            <div className="relative">
              <input
                type="password"
                value={accessToken}
                onChange={(e) => setAccessToken(e.target.value)}
                placeholder="ya29.a0AfH6SM... (Leave blank to use settings token)"
                className="w-full bg-black/50 border border-white/15 focus:border-red-500 text-white rounded-xl px-4 py-2.5 outline-none font-mono text-xs"
              />
              <Lock className="w-4 h-4 absolute right-3 top-1/2 -translate-y-1/2 text-on-surface-variant" />
            </div>
            <p className="text-[11px] text-on-surface-variant/70 mt-1 font-mono">
              If omitted, Quran Reels Creator uses the default token configured in Publisher Settings.
            </p>
          </div>

          <div className="flex items-center justify-end gap-3 pt-3 border-t border-white/10">
            <Button
              type="button"
              variant="ghost"
              size="md"
              onClick={onClose}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              variant="primary"
              size="md"
              className="bg-red-600 hover:bg-red-500 text-white border-none shadow-lg shadow-red-600/30"
              icon={<YouTubeIcon className="w-4 h-4" />}
            >
              Add Channel
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
};
