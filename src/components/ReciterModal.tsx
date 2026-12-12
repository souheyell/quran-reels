import { useState, useRef, useEffect } from 'react'
import type { LucideIcon } from 'lucide-react'
import {
  Sparkles,
  Star,
  Building2,
  Crown,
  Radio,
  Mic,
  ScrollText,
  Plus,
  X,
  Search,
  Save,
} from 'lucide-react'
import type { Reciter, ReciterCategory } from '../types'
import {
  ALL_RECITERS,
  searchReciters,
  getReciterSampleAudioUrl,
} from '../api/quran'
import {
  loadFavoriteReciterIds,
  saveFavoriteReciterIds,
  loadCustomReciters,
  saveCustomReciters,
} from '../lib/storage'

interface ReciterModalProps {
  currentReciterId: string
  isOpen: boolean
  onSelectReciter: (reciterId: string) => void
  onClose: () => void
}

type TabType = 'all' | 'favorites' | ReciterCategory | 'custom'

const TAB_LABELS: Array<{ id: TabType; label: string; Icon: LucideIcon }> = [
  { id: 'all', label: 'All Reciters', Icon: Sparkles },
  { id: 'favorites', label: 'My Library', Icon: Star },
  { id: 'haramain', label: 'Haramain Imams', Icon: Building2 },
  { id: 'golden-age', label: 'Golden Age', Icon: Crown },
  { id: 'contemporary', label: 'Contemporary', Icon: Radio },
  { id: 'mujawwad', label: 'Mujawwad', Icon: Mic },
  { id: 'warsh', label: 'Warsh & Qalun', Icon: ScrollText },
  { id: 'custom', label: 'Add Custom', Icon: Plus },
]

export function ReciterModal({
  currentReciterId,
  isOpen,
  onSelectReciter,
  onClose,
}: ReciterModalProps) {
  const [activeTab, setActiveTab] = useState<TabType>('all')
  const [searchQuery, setSearchQuery] = useState('')
  const [favoriteIds, setFavoriteIds] = useState<string[]>([])
  const [customReciters, setCustomReciters] = useState<Reciter[]>([])
  const [playingId, setPlayingId] = useState<string | null>(null)

  // Custom reciter form state
  const [customName, setCustomName] = useState('')
  const [customArabicName, setCustomArabicName] = useState('')
  const [customFolder, setCustomFolder] = useState('')
  const [customCategory, setCustomCategory] = useState<ReciterCategory>('contemporary')

  const audioRef = useRef<HTMLAudioElement | null>(null)

  // Load saved favorites & custom reciters
  useEffect(() => {
    if (isOpen) {
      setFavoriteIds(loadFavoriteReciterIds())
      setCustomReciters(loadCustomReciters())
    }
  }, [isOpen])

  // Stop audio snippet on modal close or unmount
  useEffect(() => {
    return () => {
      if (audioRef.current) {
        audioRef.current.pause()
        audioRef.current = null
      }
    }
  }, [])

  if (!isOpen) return null

  const handleToggleFavorite = (e: React.MouseEvent, id: string) => {
    e.stopPropagation()
    const updated = favoriteIds.includes(id)
      ? favoriteIds.filter((favId) => favId !== id)
      : [...favoriteIds, id]
    setFavoriteIds(updated)
    saveFavoriteReciterIds(updated)
  }

  const handlePlaySample = (e: React.MouseEvent, reciterId: string) => {
    e.stopPropagation()
    if (playingId === reciterId) {
      audioRef.current?.pause()
      setPlayingId(null)
      return
    }

    if (audioRef.current) {
      audioRef.current.pause()
    }

    const sampleUrl = getReciterSampleAudioUrl(reciterId, customReciters)
    const audio = new Audio(sampleUrl)
    audio.onended = () => setPlayingId(null)
    audio.onerror = () => setPlayingId(null)
    audio.play().catch(() => setPlayingId(null))
    audioRef.current = audio
    setPlayingId(reciterId)
  }

  const handleSelect = (reciterId: string) => {
    if (audioRef.current) {
      audioRef.current.pause()
      setPlayingId(null)
    }
    onSelectReciter(reciterId)
    onClose()
  }

  const handleAddCustomReciter = (e: React.FormEvent) => {
    e.preventDefault()
    if (!customName.trim() || !customFolder.trim()) return

    const newId = `custom.${customFolder.trim().toLowerCase().replace(/[^a-z0-9]/g, '_')}`
    const newReciter: Reciter = {
      id: newId,
      name: customName.trim(),
      arabicName: customArabicName.trim() || undefined,
      subfolder: customFolder.trim(),
      category: customCategory,
      isCustom: true,
      bitrate: '128kbps',
      style: 'Custom',
    }

    const updated = [...customReciters, newReciter]
    setCustomReciters(updated)
    saveCustomReciters(updated)

    // Also add to favorites
    const updatedFavs = [...favoriteIds, newId]
    setFavoriteIds(updatedFavs)
    saveFavoriteReciterIds(updatedFavs)

    // Reset form & select
    setCustomName('')
    setCustomArabicName('')
    setCustomFolder('')
    setActiveTab('favorites')
    handleSelect(newId)
  }

  const recitersList = searchReciters(
    searchQuery,
    activeTab === 'all' ? 'all' : activeTab === 'favorites' ? 'favorites' : (activeTab as ReciterCategory),
    favoriteIds,
    customReciters,
  )

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="reciter-modal-dialog" onClick={(e) => e.stopPropagation()}>
        {/* Modal Header */}
        <div className="reciter-modal-header">
          <div className="reciter-header-info">
            <h2 className="reciter-modal-title">
              <Mic className="reciter-title-icon w-5 h-5" aria-hidden="true" />
              <span>Quran Reciters Library (مكتبة القراء)</span>
            </h2>
            <p className="reciter-modal-sub">
              Browse 50+ classical &amp; contemporary reciters, preview voices, and curate your library
            </p>
          </div>
          <button
            type="button"
            className="reciter-close-btn"
            onClick={onClose}
            title="Close reciters library"
            aria-label="Close reciters library"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        {/* Search Bar */}
        <div className="reciter-search-row">
          <div className="reciter-search-input-wrap">
            <Search className="search-icon-prefix w-4 h-4" aria-hidden="true" />
            <input
              type="search"
              placeholder="Search by Qari name in English or Arabic (e.g. Alafasy, المنشاوي, Sudais, Dosari)..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="reciter-search-input"
              autoFocus
            />
            {searchQuery && (
              <button
                type="button"
                className="search-clear-btn"
                onClick={() => setSearchQuery('')}
                aria-label="Clear search"
              >
                <X className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            )}
          </div>
        </div>

        {/* Category Filter Tabs */}
        <div className="reciter-category-tabs">
          {TAB_LABELS.map(({ id, label, Icon }) => {
            const count =
              id === 'favorites'
                ? favoriteIds.length
                : id === 'all'
                  ? ALL_RECITERS.length + customReciters.length
                  : id === 'custom'
                    ? customReciters.length
                    : ALL_RECITERS.filter((r) => r.category === id).length

            return (
              <button
                key={id}
                type="button"
                className={`reciter-tab-btn ${activeTab === id ? 'active' : ''}`}
                onClick={() => setActiveTab(id)}
              >
                <Icon className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{label}</span>
                <span className="reciter-tab-count">{count}</span>
              </button>
            )
          })}
        </div>

        {/* Reciters List / Custom Form */}
        <div className="reciter-modal-content">
          {activeTab === 'custom' ? (
            <form className="custom-reciter-form" onSubmit={handleAddCustomReciter}>
              <h3 className="custom-form-title" style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                <Plus className="w-4 h-4" aria-hidden="true" />
                <span>Add Custom EveryAyah Reciter</span>
              </h3>
              <p className="custom-form-desc">
                Add any reciter folder available on EveryAyah.com (e.g. <code>Husary_128kbps</code>, <code>Ghamadi_40kbps</code>, <code>AbdulSamad_64kbps_QuranExplorer.Com</code>).
              </p>

              <div className="custom-form-fields">
                <label>
                  Reciter Name (English)
                  <input
                    type="text"
                    required
                    placeholder="e.g. Sheikh Abdul Basit (Murattal)"
                    value={customName}
                    onChange={(e) => setCustomName(e.target.value)}
                  />
                </label>

                <label>
                  Arabic Name (Optional)
                  <input
                    type="text"
                    placeholder="e.g. الشيخ عبد الباسط عبد الصمد"
                    value={customArabicName}
                    onChange={(e) => setCustomArabicName(e.target.value)}
                    dir="rtl"
                  />
                </label>

                <label>
                  EveryAyah Folder Name
                  <input
                    type="text"
                    required
                    placeholder="e.g. Abdul_Basit_Murattal_192kbps"
                    value={customFolder}
                    onChange={(e) => setCustomFolder(e.target.value)}
                  />
                </label>

                <label>
                  Category
                  <select
                    value={customCategory}
                    onChange={(e) => setCustomCategory(e.target.value as ReciterCategory)}
                  >
                    <option value="contemporary">Contemporary (معاصر)</option>
                    <option value="golden-age">Golden Age (العصر الذهبي)</option>
                    <option value="haramain">Haramain Imam (أئمة الحرمين)</option>
                    <option value="mujawwad">Mujawwad (مجود)</option>
                    <option value="warsh">Warsh / Qalun (ورش وقالون)</option>
                  </select>
                </label>
              </div>

              <div className="custom-form-actions">
                <button type="submit" className="btn btn-export-primary" style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}>
                  <Save className="w-4 h-4" aria-hidden="true" />
                  <span>Save &amp; Select Reciter</span>
                </button>
              </div>
            </form>
          ) : recitersList.length === 0 ? (
            <div className="reciter-empty-state">
              <Search className="empty-state-icon w-8 h-8" aria-hidden="true" />
              <p className="empty-state-text">
                {activeTab === 'favorites'
                  ? 'Your reciter library is empty. Click the star on any Qari to add them!'
                  : 'No reciters found matching your search query.'}
              </p>
              {searchQuery && (
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => setSearchQuery('')}
                >
                  Clear Search
                </button>
              )}
            </div>
          ) : (
            <div className="reciters-grid">
              {recitersList.map((reciter) => {
                const isSelected = reciter.id === currentReciterId
                const isFav = favoriteIds.includes(reciter.id)
                const isPlaying = playingId === reciter.id

                return (
                  <div
                    key={reciter.id}
                    className={`reciter-card ${isSelected ? 'selected' : ''}`}
                    onClick={() => handleSelect(reciter.id)}
                  >
                    <div className="reciter-card-top">
                      <div className="reciter-avatar-wrap">
                        <span className="reciter-avatar-icon">
                          {reciter.category === 'haramain' ? (
                            <Building2 className="w-4 h-4" aria-hidden="true" />
                          ) : reciter.category === 'golden-age' ? (
                            <Crown className="w-4 h-4" aria-hidden="true" />
                          ) : reciter.category === 'mujawwad' ? (
                            <Mic className="w-4 h-4" aria-hidden="true" />
                          ) : (
                            <Sparkles className="w-4 h-4" aria-hidden="true" />
                          )}
                        </span>
                      </div>

                      <div className="reciter-card-info">
                        <div className="reciter-card-name-row">
                          <span className="reciter-card-name">{reciter.name}</span>
                          {isSelected && <span className="reciter-active-pill">ACTIVE</span>}
                        </div>
                        {reciter.arabicName && (
                          <span className="reciter-card-arabic" dir="rtl">
                            {reciter.arabicName}
                          </span>
                        )}
                        <div className="reciter-card-meta">
                          {reciter.style && <span className="meta-badge">{reciter.style}</span>}
                          {reciter.country && <span className="meta-badge">{reciter.country}</span>}
                          {reciter.bitrate && <span className="meta-badge meta-bitrate">{reciter.bitrate}</span>}
                        </div>
                      </div>
                    </div>

                    <div className="reciter-card-actions">
                      <button
                        type="button"
                        className={`btn-preview-snippet ${isPlaying ? 'playing' : ''}`}
                        onClick={(e) => handlePlaySample(e, reciter.id)}
                        title="Preview audio sample (Al-Fatiha 1:1)"
                      >
                        {isPlaying ? '⏸ Pause' : '▶ Preview Voice'}
                      </button>

                      <button
                        type="button"
                        className={`btn-fav-star ${isFav ? 'starred' : ''}`}
                        onClick={(e) => handleToggleFavorite(e, reciter.id)}
                        title={isFav ? 'Remove from My Library' : 'Add to My Library'}
                      >
                        {isFav ? '⭐' : '☆'}
                      </button>
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </div>

        {/* Modal Footer */}
        <div className="reciter-modal-footer">
          <span className="modal-footer-stats">
            Showing {recitersList.length} reciters · Audio streamed via EveryAyah High-Speed CDN
          </span>
          <button type="button" className="btn btn-sm" onClick={onClose}>
            Done
          </button>
        </div>
      </div>
    </div>
  )
}
