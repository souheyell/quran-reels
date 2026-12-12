import React, { useState } from 'react';
import { X, Lock } from 'lucide-react';
import { useStudio } from '../../context/StudioContext';
import { Button } from '../shared';

interface AddTikTokModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const AddTikTokModal: React.FC<AddTikTokModalProps> = ({ isOpen, onClose }) => {
  const { addTikTokAccount, showToast } = useStudio();
  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [accessToken, setAccessToken] = useState('');

  if (!isOpen) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!username.trim()) {
      showToast('Please enter a TikTok username', 'warning');
      return;
    }

    addTikTokAccount({
      username: username.trim().replace(/^@/, ''),
      displayName: displayName.trim() || `@${username.trim().replace(/^@/, '')}`,
      accessToken: accessToken.trim(),
    });

    setUsername('');
    setDisplayName('');
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85 backdrop-blur-md animate-in fade-in duration-200 overflow-y-auto">
      <div className="glass-panel-elevated bg-[#051424]/95 border-white/15 rounded-3xl p-6 md:p-8 max-w-lg w-full shadow-obsidian-modal border ring-1 ring-cyan-500/20 space-y-5 my-8">
        <div className="flex items-center justify-between pb-4 border-b border-white/10">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-cyan-500 text-black font-bold flex items-center justify-center shadow-lg shadow-cyan-500/30">
              🎵
            </div>
            <div>
              <h3 className="font-serif font-bold text-white text-base">
                Add TikTok Account
              </h3>
              <p className="text-xs font-mono text-on-surface-variant">
                TikTok Content Posting API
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
              TikTok Username (@handle) <span className="text-cyan-400">*</span>
            </label>
            <input
              type="text"
              required
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="e.g. @quran_daily_reels"
              className="w-full bg-black/50 border border-white/15 focus:border-cyan-400 text-white rounded-xl px-4 py-2.5 outline-none font-mono text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-mono text-on-surface-variant mb-1 uppercase font-bold">
              Display Name (Optional)
            </label>
            <input
              type="text"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              placeholder="e.g. Quran Reminders Official"
              className="w-full bg-black/50 border border-white/15 focus:border-cyan-400 text-white rounded-xl px-4 py-2.5 outline-none font-mono text-xs"
            />
          </div>

          <div>
            <label className="block text-xs font-mono text-on-surface-variant mb-1 uppercase font-bold">
              User Access Token (Optional)
            </label>
            <div className="relative">
              <input
                type="password"
                value={accessToken}
                onChange={(e) => setAccessToken(e.target.value)}
                placeholder="TikTok OAuth User Access Token"
                className="w-full bg-black/50 border border-white/15 focus:border-cyan-400 text-white rounded-xl px-4 py-2.5 outline-none font-mono text-xs"
              />
              <Lock className="w-4 h-4 absolute right-3 top-1/2 -translate-y-1/2 text-on-surface-variant" />
            </div>
          </div>

          <div className="flex items-center justify-end gap-3 pt-3 border-t border-white/10">
            <Button type="button" variant="ghost" size="md" onClick={onClose}>
              Cancel
            </Button>
            <Button
              type="submit"
              variant="primary"
              size="md"
              className="bg-cyan-500 hover:bg-cyan-400 text-black font-bold border-none shadow-lg shadow-cyan-500/30"
            >
              Add TikTok Account
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
};
