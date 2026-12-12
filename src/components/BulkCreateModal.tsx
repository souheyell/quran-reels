import { useState, useRef, useEffect, useMemo } from 'react'
import type { ReelConfig } from '../types'
import {
  SURAHS_INDEX,
  RAMADAN_30_DAYS_PACK,
  THEMATIC_PACKS,
  splitSurahIntoChunks,
  parseCustomVerseList,
  type BulkItem,
  type PackCategory,
} from '../lib/bulkPacks'
import {
  renderBulkItem,
  createBatchZip,
  downloadBatchZip,
  type BackgroundStrategy,
  type ReciterStrategy,
  type BatchItemStatus,
  type ManifestFormat,
  POPULAR_SHUFFLE_RECITERS,
  formatDurationMs,
  formatDurationSecsDetailed,
  prepareBatchManifestAndFiles,
  getSurahSlug,
} from '../lib/bulkExporter'
import {
  saveBulkPackToServer,
  openExportFolder,
  buildUploaderCliCommand,
  getStoredCliTemplate,
  setStoredCliTemplate,
} from '../lib/exportDestination'
import {
  estimateBulkItemDurationSeconds,
  formatEstimatedDuration,
  formatTotalBatchEstimate,
  getSocialDurationCategory,
} from '../lib/durationEstimator'
import { ALL_RECITERS } from '../api/quran'
import {
  getAllAvailableScenes,
  getAllStockVideoLoops,
  getLocalMediaCurated,
  STOCK_CATEGORIES,
  getImagesForCategory,
  getRandomScene,
  getRandomScenesBatch,
} from '../api/unsplash'
import { shareReelVideo } from '../lib/share'
import { saveAndDownloadBlob } from '../lib/export'
import { acquireWakeLock, releaseWakeLock } from '../lib/wakeLock'
import { notifyBatchComplete } from '../lib/notifications'
import { useStudio } from '../publisher/context/StudioContext'

interface BulkCreateModalProps {
  isOpen: boolean
  onClose: () => void
  baseConfig: ReelConfig
  editionId: string
  reciterId: string
  onOpenPublisher?: (packFolder?: string) => void
  embedded?: boolean
}

type BulkTab = 'surah' | 'ramadan' | 'themes' | 'custom'

const POPULAR_SURAH_PICKS = [
  { number: 67, name: 'Al-Mulk', arabic: 'الملك', icon: '👑' },
  { number: 18, name: 'Al-Kahf', arabic: 'الكهف', icon: '🕌' },
  { number: 55, name: 'Ar-Rahman', arabic: 'الرحمن', icon: '🌿' },
  { number: 56, name: 'Al-Waqi\'ah', arabic: 'الواقعة', icon: '🌌' },
  { number: 36, name: 'Ya-Sin', arabic: 'يس', icon: '🕊️' },
  { number: 76, name: 'Al-Insan', arabic: 'الإنسان', icon: '✨' },
  { number: 19, name: 'Maryam', arabic: 'مريم', icon: '🌸' },
  { number: 12, name: 'Yusuf', arabic: 'يوسف', icon: '📖' },
  { number: 2, name: 'Al-Baqarah', arabic: 'البقرة', icon: '⚡' },
  { number: 24, name: 'An-Nur', arabic: 'النور', icon: '💡' },
  { number: 73, name: 'Al-Muzzammil', arabic: 'المزمل', icon: '🌙' },
  { number: 94, name: 'Ash-Sharh', arabic: 'الشرح', icon: '🤲' },
]

const QUICK_AYAH_TEMPLATES = [
  { label: 'Ayat al-Kursi (2:255)', code: '2:255' },
  { label: 'Last 2 of Baqarah (2:285-286)', code: '2:285-286' },
  { label: 'First 10 of Kahf (18:1-10)', code: '18:1-10' },
  { label: 'Ar-Rahman 1-13 (55:1-13)', code: '55:1-13' },
  { label: 'Al-Mulk 1-5 (67:1-5)', code: '67:1-5' },
  { label: 'Ash-Sharh (94:1-8)', code: '94:1-8' },
  { label: 'The 3 Quls (112, 113, 114)', code: '112:1-4\n113:1-5\n114:1-6' },
  { label: 'Du\'a of Yunus (21:87)', code: '21:87' },
  { label: 'Light Verse (24:35)', code: '24:35' },
  { label: 'Closing of Al-Hashr (59:22-24)', code: '59:22-24' },
  { label: 'Du\'a of Musa (20:25-28)', code: '20:25-28' },
  { label: 'Forgiveness (39:53)', code: '39:53' },
]

const THEME_CATEGORIES: Array<{ id: PackCategory; label: string; icon: string }> = [
  { id: 'all', label: 'All Collections', icon: '🌟' },
  { id: 'popular', label: 'Popular & Daily', icon: '👑' },
  { id: 'duas', label: 'Duas & Invocations', icon: '🤲' },
  { id: 'protection', label: 'Ruqyah & Shield', icon: '🛡️' },
  { id: 'friday-night', label: 'Friday & Tahajjud', icon: '🕌' },
  { id: 'jannah-akhirah', label: 'Jannah & Akhirah', icon: '🌺' },
  { id: 'family-virtues', label: 'Family & Virtues', icon: '💖' },
]

export function BulkCreateModal({
  isOpen,
  onClose,
  baseConfig,
  editionId,
  reciterId,
  onOpenPublisher,
  embedded = false,
}: BulkCreateModalProps) {
  const studio = useStudio()
  const [activeTab, setActiveTab] = useState<BulkTab>('surah')

  // Surah splitter state
  const [selectedSurah, setSelectedSurah] = useState<number>(67) // Default Al-Mulk
  const [chunkSize, setChunkSize] = useState<number>(3) // Default 3 ayahs per reel
  const [surahStartAyat, setSurahStartAyat] = useState<number>(1)
  const [surahEndAyat, setSurahEndAyat] = useState<number>(30)

  // Thematic pack state
  const [selectedThemeId, setSelectedThemeId] = useState<string>('pack-duas')
  const [themeCategory, setThemeCategory] = useState<PackCategory>('all')

  // Custom list state
  const [customTextInput, setCustomTextInput] = useState<string>(
    '2:255\n3:18-19\n18:1-4\n55:1-13\n67:1-5\n94:1-8\n112:1-4',
  )

  // Current Surah metadata
  const currentSurahMeta = useMemo(() => {
    return SURAHS_INDEX.find((s) => s.number === selectedSurah)
  }, [selectedSurah])

  // Sync Start / End Ayahs when Surah changes
  useEffect(() => {
    if (currentSurahMeta) {
      setSurahStartAyat(1)
      setSurahEndAyat(currentSurahMeta.totalAyahs)
    }
  }, [selectedSurah, currentSurahMeta])

  // Filtered Thematic Collections
  const filteredThemes = useMemo(() => {
    if (themeCategory === 'all') return THEMATIC_PACKS
    return THEMATIC_PACKS.filter((p) => p.category === themeCategory)
  }, [themeCategory])

  // Auto-sync selectedThemeId if current is filtered out
  useEffect(() => {
    if (activeTab === 'themes') {
      const exists = filteredThemes.some((p) => p.id === selectedThemeId)
      if (!exists && filteredThemes.length > 0) {
        setSelectedThemeId(filteredThemes[0].id)
      }
    }
  }, [themeCategory, activeTab, filteredThemes, selectedThemeId])

  // Background & Reciter Strategies
  const [bgStrategy, setBgStrategy] = useState<BackgroundStrategy>('random-scenes')
  const [reciterStrategy, setReciterStrategy] = useState<ReciterStrategy>('selected')
  const [bulkReciterId, setBulkReciterId] = useState<string>(reciterId || 'ar.alafasy')

  // Target Destination & Social Branding / Copyright
  const [targetPlatform, setTargetPlatform] = useState<'youtube' | 'instagram' | 'facebook' | 'tiktok' | 'all'>('youtube')
  const [selectedChannelId, setSelectedChannelId] = useState<string>('')
  const [embedCopyright, setEmbedCopyright] = useState<boolean>(true)
  const [copyrightIcon, setCopyrightIcon] = useState<ReelConfig['footer']['icon']>('youtube')
  const [copyrightText, setCopyrightText] = useState<string>('')
  const [copyrightOpacity, setCopyrightOpacity] = useState<number>(0.85)
  const [copyrightFontSize, setCopyrightFontSize] = useState<number>(26)

  // Auto-sync copyright branding whenever target platform changes
  useEffect(() => {
    if (targetPlatform === 'youtube') {
      setCopyrightIcon('youtube');
      const yt = (studio?.youtubeChannels || [])[0];
      if (yt) {
        setSelectedChannelId(yt.id);
        setCopyrightText(yt.handle || yt.title);
      } else {
        setSelectedChannelId('');
        if (!copyrightText || copyrightText.includes('@quran') || copyrightText.includes('Page')) {
          setCopyrightText('@QuranShorts');
        }
      }
    } else if (targetPlatform === 'instagram') {
      setCopyrightIcon('instagram');
      const pageWithIg = (studio?.pages || []).find((p) => p.instagramBusinessAccount);
      if (pageWithIg?.instagramBusinessAccount) {
        setSelectedChannelId(pageWithIg.id);
        setCopyrightText(`@${pageWithIg.instagramBusinessAccount.username}`);
      } else {
        setSelectedChannelId('');
        if (!copyrightText || copyrightText.includes('Shorts')) {
          setCopyrightText('@quran_reels');
        }
      }
    } else if (targetPlatform === 'facebook') {
      setCopyrightIcon('copyright');
      const page = (studio?.pages || [])[0];
      if (page) {
        setSelectedChannelId(page.id);
        setCopyrightText(page.name);
      } else {
        setSelectedChannelId('');
        if (!copyrightText) setCopyrightText('Quran Reminders');
      }
    } else if (targetPlatform === 'tiktok') {
      setCopyrightIcon('tiktok');
      const tt = (studio?.tiktokAccounts || [])[0];
      if (tt) {
        setSelectedChannelId(tt.id);
        setCopyrightText(`@${tt.username}`);
      } else {
        setSelectedChannelId('');
        if (!copyrightText) setCopyrightText('@quran_tiktok');
      }
    } else {
      setCopyrightIcon('copyright');
      if (!copyrightText) setCopyrightText('Quran Reflections');
    }
  }, [targetPlatform, studio?.youtubeChannels, studio?.pages, studio?.tiktokAccounts]);

  const handleSelectChannel = (channelId: string) => {
    setSelectedChannelId(channelId);
    if (!channelId) return;

    if (targetPlatform === 'youtube') {
      const found = (studio?.youtubeChannels || []).find((c) => c.id === channelId);
      if (found) setCopyrightText(found.handle || found.title);
    } else if (targetPlatform === 'instagram') {
      const found = (studio?.pages || []).find((p) => p.id === channelId);
      if (found?.instagramBusinessAccount) {
        setCopyrightText(`@${found.instagramBusinessAccount.username}`);
      } else if (found) {
        setCopyrightText(found.handle || found.name);
      }
    } else if (targetPlatform === 'facebook') {
      const found = (studio?.pages || []).find((p) => p.id === channelId);
      if (found) setCopyrightText(found.name);
    } else if (targetPlatform === 'tiktok') {
      const found = (studio?.tiktokAccounts || []).find((t) => t.id === channelId);
      if (found) setCopyrightText(`@${found.username}`);
    }
  };

  // Available scenes memoized for the selectors
  const allAvailableScenes = useMemo(() => getAllAvailableScenes(), [])
  const availableVideos = useMemo(() => getAllStockVideoLoops(), [])
  const localImages = useMemo(() => getLocalMediaCurated().images, [])
  const popularWallpapers = useMemo(() => {
    const raw = STOCK_CATEGORIES.flatMap((cat) => getImagesForCategory(cat).slice(0, 2))
    const seen = new Set<string>()
    return raw.filter((p) => {
      if (seen.has(p.full)) return false
      seen.add(p.full)
      return true
    })
  }, [])

  // Grouped reciters for the selector
  const groupedReciters = useMemo(() => {
    return {
      popular: ALL_RECITERS.filter((r) => r.category === 'contemporary'),
      haramain: ALL_RECITERS.filter((r) => r.category === 'haramain'),
      goldenAge: ALL_RECITERS.filter((r) => r.category === 'golden-age'),
      mujawwad: ALL_RECITERS.filter((r) => r.category === 'mujawwad'),
      warsh: ALL_RECITERS.filter((r) => r.category === 'warsh'),
    }
  }, [])

  // Helper to get reciter name for a queue item
  const getItemReciterName = (item: BulkItem, index: number) => {
    if (item.reciterId) {
      const r = ALL_RECITERS.find((rec) => rec.id === item.reciterId)
      return r ? r.name.split(' (')[0] : item.reciterId
    }
    if (reciterStrategy === 'shuffle') {
      const shufflePick = POPULAR_SHUFFLE_RECITERS[index % POPULAR_SHUFFLE_RECITERS.length]
      return `🔀 ${shufflePick.name.split(' (')[0]}`
    }
    const r = ALL_RECITERS.find((rec) => rec.id === bulkReciterId)
    return r ? r.name.split(' (')[0] : 'Selected Qari'
  }

  // Update reciter for individual reel in queue
  const updateItemReciter = (itemId: string, newReciterId: string) => {
    setQueue((prev) =>
      prev.map((it) => (it.id === itemId ? { ...it, reciterId: newReciterId || undefined } : it)),
    )
  }

  // Update scene for individual reel in queue
  const updateItemScene = (itemId: string, newSceneUrl: string) => {
    if (!newSceneUrl) {
      setQueue((prev) =>
        prev.map((it) =>
          it.id === itemId
            ? { ...it, backgroundUrl: undefined, backgroundType: undefined, backgroundTitle: undefined }
            : it,
        ),
      )
      return
    }
    const found = allAvailableScenes.find((s) => s.full === newSceneUrl)
    setQueue((prev) =>
      prev.map((it) =>
        it.id === itemId
          ? {
              ...it,
              backgroundUrl: newSceneUrl,
              backgroundType:
                found?.mediaType ||
                (/\.(mp4|webm|mov|m4v)($|\?)/i.test(newSceneUrl) ? 'video' : 'image'),
              backgroundTitle: found?.title || 'Custom Scene',
            }
          : it,
      ),
    )
  }

  // Randomize scene for single queue item
  const randomizeSingleItemScene = (itemId: string) => {
    const mode =
      bgStrategy === 'random-videos'
        ? 'video'
        : bgStrategy === 'random-wallpapers'
          ? 'image'
          : 'all'
    const scene = getRandomScene(mode)
    setQueue((prev) =>
      prev.map((it) =>
        it.id === itemId
          ? {
              ...it,
              backgroundUrl: scene.full,
              backgroundType: scene.mediaType,
              backgroundTitle: scene.title,
            }
          : it,
      ),
    )
    showToast(`🎲 Assigned random scene: ${scene.title}`)
  }

  // Randomize all scenes across queue with 100% unique selection
  const handleRandomizeAllScenes = () => {
    if (queue.length === 0) return
    const mode =
      bgStrategy === 'random-videos'
        ? 'video'
        : bgStrategy === 'random-wallpapers'
          ? 'image'
          : 'all'
    const randomBatch = getRandomScenesBatch(queue.length, mode)
    setQueue((prev) =>
      prev.map((it, idx) => ({
        ...it,
        backgroundUrl: randomBatch[idx]?.full,
        backgroundType: randomBatch[idx]?.mediaType,
        backgroundTitle: randomBatch[idx]?.title,
      })),
    )
    showToast(`🎲 100% Random scenes assigned to all ${queue.length} reels!`)
  }

  // Reset all scenes in queue to dynamic auto
  const handleResetAllScenes = () => {
    setQueue((prev) =>
      prev.map((it) => ({
        ...it,
        backgroundUrl: undefined,
        backgroundType: undefined,
        backgroundTitle: undefined,
      })),
    )
    showToast('Reset all reels to dynamic random scenes')
  }

  // Generation queue state
  const [queue, setQueue] = useState<BulkItem[]>([])
  const [selectedItemIds, setSelectedItemIds] = useState<Set<string>>(new Set())
  const [isProcessing, setIsProcessing] = useState(false)
  const [currentQueueIndex, setCurrentQueueIndex] = useState(-1)
  const [batchStatuses, setBatchStatuses] = useState<Record<string, BatchItemStatus>>({})
  const [overallPercent, setOverallPercent] = useState(0)
  const [zipProgress, setZipProgress] = useState<number | null>(null)
  const [previewVideoUrl, setPreviewVideoUrl] = useState<string | null>(null)
  const [toastMessage, setToastMessage] = useState<string | null>(null)
  const [batchDone, setBatchDone] = useState(false)
  const [zipDownloaded, setZipDownloaded] = useState(false)
  const [manifestFormat, setManifestFormat] = useState<ManifestFormat>('array')

  const [serverSaveStatus, setServerSaveStatus] = useState<{
    saved: boolean
    folderPath?: string
    manifestPath?: string
    cliCommand?: string
    error?: string
  } | null>(null)
  const [isSavingToServer, setIsSavingToServer] = useState(false)
  const [serverSaveProgressText, setServerSaveProgressText] = useState<string>('')
  const [lastPackFolderName, setLastPackFolderName] = useState<string>('')
  const [cliTemplate, setCliTemplate] = useState<string>(() => getStoredCliTemplate())
  const [showCliConfig, setShowCliConfig] = useState(false)
  const [isHubCollapsed, setIsHubCollapsed] = useState(false)
  const [copiedField, setCopiedField] = useState<'folder' | 'cmd' | null>(null)

  const isCancelledRef = useRef(false)
  const toastTimerRef = useRef<number | null>(null)

  const showToast = (msg: string) => {
    setToastMessage(msg)
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current)
    toastTimerRef.current = window.setTimeout(() => setToastMessage(null), 4000)
  }

  const handleUpdateCliTemplate = (newTmpl: string) => {
    setCliTemplate(newTmpl)
    setStoredCliTemplate(newTmpl)
    if (serverSaveStatus?.folderPath) {
      const updatedCmd = buildUploaderCliCommand({
        folderPath: serverSaveStatus.folderPath,
        manifestPath: serverSaveStatus.manifestPath,
        template: newTmpl,
      })
      setServerSaveStatus((prev) => (prev ? { ...prev, cliCommand: updatedCmd } : null))
    }
  }

  const handleCopyText = (text: string, field: 'folder' | 'cmd') => {
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      navigator.clipboard.writeText(text).catch(() => {})
      setCopiedField(field)
      setTimeout(() => setCopiedField(null), 3000)
      showToast(field === 'cmd' ? '📋 Copied CLI command to clipboard!' : '📁 Copied folder path to clipboard!')
    }
  }

  const handleOpenFolder = async (folderPath?: string) => {
    const res = await openExportFolder(folderPath)
    if (res.success) {
      showToast('📂 Opened export folder in Finder / Explorer!')
    } else {
      showToast(`📁 Folder: ${res.folderPath}`)
    }
  }

  // Estimate duration for each reel before ever generating
  const estimatedDurations = useMemo(() => {
    const map: Record<
      string,
      {
        durationSec: number
        formatted: string
        category: ReturnType<typeof getSocialDurationCategory>
      }
    > = {}
    queue.forEach((item) => {
      const effectiveReciter = item.reciterId || bulkReciterId
      const dur = estimateBulkItemDurationSeconds(
        item,
        effectiveReciter,
        baseConfig.text?.ayahPauseDelay ?? 0.5,
      )
      map[item.id] = {
        durationSec: dur,
        formatted: formatEstimatedDuration(dur),
        category: getSocialDurationCategory(dur),
      }
    })
    return map
  }, [queue, bulkReciterId, baseConfig.text?.ayahPauseDelay])

  // Total estimated duration of currently selected items
  const totalEstimatedSeconds = useMemo(() => {
    return queue
      .filter((item) => selectedItemIds.has(item.id))
      .reduce((acc, item) => acc + (estimatedDurations[item.id]?.durationSec || 0), 0)
  }, [queue, selectedItemIds, estimatedDurations])

  // Quick estimator for chunk size options in Surah Splitter
  const getChunkEstimate = (size: number) => {
    const dummyItem: BulkItem = {
      id: 'preview',
      title: 'Preview',
      surah: selectedSurah,
      startAyat: surahStartAyat || 1,
      count: size,
    }
    const dur = estimateBulkItemDurationSeconds(
      dummyItem,
      bulkReciterId,
      baseConfig.text?.ayahPauseDelay ?? 0.5,
    )
    return formatEstimatedDuration(dur)
  }

  // Update preview queue based on tab selections
  useEffect(() => {
    let items: BulkItem[] = []
    if (activeTab === 'surah') {
      const maxAyahs = currentSurahMeta?.totalAyahs || 7
      const validEnd = Math.max(1, Math.min(surahEndAyat || maxAyahs, maxAyahs))
      const validStart = Math.max(1, Math.min(surahStartAyat || 1, validEnd))
      items = splitSurahIntoChunks(selectedSurah, chunkSize, validStart, validEnd)
    } else if (activeTab === 'ramadan') {
      items = RAMADAN_30_DAYS_PACK.items
    } else if (activeTab === 'themes') {
      const pack = THEMATIC_PACKS.find((p) => p.id === selectedThemeId)
      items = pack ? pack.items : []
    } else if (activeTab === 'custom') {
      items = parseCustomVerseList(customTextInput)
    }

    setQueue(items)
    setSelectedItemIds(new Set(items.map((it) => it.id)))
    // Reset done state whenever the queue config changes
    setBatchDone(false)
    setZipDownloaded(false)
  }, [
    activeTab,
    selectedSurah,
    chunkSize,
    surahStartAyat,
    surahEndAyat,
    currentSurahMeta,
    selectedThemeId,
    customTextInput,
  ])

  // Append a quick Ayah template snippet to custom text input
  const handleAddTemplate = (code: string) => {
    setCustomTextInput((prev) => {
      const trimmed = prev.trim()
      if (!trimmed) return code
      return `${trimmed}\n${code}`
    })
    showToast('✨ Added verse to custom selection!')
  }

  // Toggle item selection
  const toggleSelectItem = (id: string) => {
    const next = new Set(selectedItemIds)
    if (next.has(id)) {
      next.delete(id)
    } else {
      next.add(id)
    }
    setSelectedItemIds(next)
  }

  // Select / Deselect All
  const toggleSelectAll = () => {
    if (selectedItemIds.size === queue.length) {
      setSelectedItemIds(new Set())
    } else {
      setSelectedItemIds(new Set(queue.map((it) => it.id)))
    }
  }

  // Start Batch Generation
  const handleStartBatch = async () => {
    const itemsToProcess = queue.filter((it) => selectedItemIds.has(it.id))
    if (itemsToProcess.length === 0) {
      showToast('Please select at least 1 reel to generate.')
      return
    }

    setIsProcessing(true)
    isCancelledRef.current = false
    setOverallPercent(0)
    setZipProgress(null)
    await acquireWakeLock()

    try {
      // Initialize statuses
      const initialStatuses: Record<string, BatchItemStatus> = {}
      itemsToProcess.forEach((it) => {
        initialStatuses[it.id] = {
          item: it,
          status: 'queued',
          progress: 0,
          message: 'Queued',
        }
      })
      setBatchStatuses(initialStatuses)

      const completedResults: Array<{
        item: BulkItem
        blob: Blob
        caption: string
        verses: import('../types').Verse[]
        durationMs: number
      }> = []

      // Pre-generate a 100% unique batch of random scenes for items without explicit scene overrides
      const isRandomMode =
        bgStrategy === 'random-scenes' ||
        bgStrategy === 'random-videos' ||
        bgStrategy === 'random-wallpapers' ||
        bgStrategy === 'random-all'

      const randomModeType =
        bgStrategy === 'random-videos'
          ? 'video'
          : bgStrategy === 'random-wallpapers'
            ? 'image'
            : 'all'

      const preassignedBatchScenes = isRandomMode
        ? getRandomScenesBatch(itemsToProcess.length, randomModeType)
        : []

      for (let i = 0; i < itemsToProcess.length; i++) {
        if (isCancelledRef.current) break

        const item = itemsToProcess[i]
        setCurrentQueueIndex(i)

        const preassigned =
          !item.backgroundUrl && preassignedBatchScenes[i]
            ? {
                url: preassignedBatchScenes[i].full,
                mediaType: preassignedBatchScenes[i].mediaType,
                title: preassignedBatchScenes[i].title,
              }
            : undefined

        setBatchStatuses((prev) => ({
          ...prev,
          [item.id]: {
            item,
            status: 'loading',
            progress: 10,
            message: 'Loading verses…',
          },
        }))

        try {
          const bulkItemConfig: ReelConfig = {
            ...baseConfig,
            footer: {
              enabled: embedCopyright && Boolean(copyrightText.trim()),
              text: copyrightText.trim(),
              icon: copyrightIcon,
              opacity: copyrightOpacity,
              fontSize: copyrightFontSize,
            },
          }

          const result = await renderBulkItem(
            item,
            i,
            bulkItemConfig,
            editionId,
            bulkReciterId,
            bgStrategy,
            (stepMessage, pct) => {
              setBatchStatuses((prev) => ({
                ...prev,
                [item.id]: {
                  item,
                  status: pct >= 100 ? 'completed' : 'rendering',
                  progress: pct,
                  message: stepMessage,
                },
              }))
            },
            reciterStrategy,
            preassigned,
          )

          const videoUrl = URL.createObjectURL(result.blob)

          setBatchStatuses((prev) => ({
            ...prev,
            [item.id]: {
              item,
              status: 'completed',
              progress: 100,
              message: `Completed (${(result.durationMs / 1000).toFixed(1)}s)`,
              blob: result.blob,
              videoUrl,
              caption: result.caption,
              verses: result.verses,
              durationMs: result.durationMs,
            },
          }))

          completedResults.push({
            item,
            blob: result.blob,
            caption: result.caption,
            verses: result.verses,
            durationMs: result.durationMs,
          })
        } catch (err) {
          console.error(`Batch render failed for ${item.title}:`, err)
          setBatchStatuses((prev) => ({
            ...prev,
            [item.id]: {
              item,
              status: 'error',
              progress: 0,
              message: 'Failed',
              error: err instanceof Error ? err.message : 'Render failed',
            },
          }))
        }

        const overall = Math.round(((i + 1) / itemsToProcess.length) * 100)
        setOverallPercent(overall)
      }

      if (completedResults.length > 0 && !isCancelledRef.current) {
        const totalBatchMs = completedResults.reduce((acc, r) => acc + (r.durationMs || 0), 0)
        showToast(`⚡ Batch Complete! ${completedResults.length} Reels Generated (${formatDurationSecsDetailed(totalBatchMs)} total duration).`)
        setBatchDone(true)
        void notifyBatchComplete('Quran Reels Batch', completedResults.length, Math.round(totalBatchMs / 1000))

        // Auto-save entire batch to server / cloudspace exports folder
        try {
          const primarySurah = completedResults[0]?.verses?.[0]?.surah || completedResults[0]?.item.surah || 1
          const surahMeta = SURAHS_INDEX.find((s) => s.number === primarySurah)
          const primarySurahName = completedResults[0]?.verses?.[0]?.surahName || surahMeta?.englishName || 'quran'
          const dateStr = new Date().toISOString().slice(0, 10).replace(/-/g, '')
          const packFolderName = `quran_pack_${getSurahSlug(primarySurah, primarySurahName)}_${dateStr}_${Date.now().toString().slice(-4)}`
          setLastPackFolderName(packFolderName)

          void handleSavePackToDisk(packFolderName, completedResults)
        } catch (saveErr) {
          console.warn('Auto-save to server exports folder skipped:', saveErr)
        }
      }
    } finally {
      setIsProcessing(false)
      setCurrentQueueIndex(-1)
      await releaseWakeLock()
    }
  }

  // Save or re-save current completed batch to server / cloudspace exports folder
  const handleSavePackToDisk = async (
    customPackName?: string,
    overrideResults?: Array<{
      item: BulkItem
      blob: Blob
      caption: string
      verses: import('../types').Verse[]
      durationMs?: number
    }>,
  ) => {
    let sourceResults: Array<{
      item: BulkItem
      blob: Blob
      caption: string
      verses: import('../types').Verse[]
      durationMs?: number
    }> = overrideResults || []

    if (sourceResults.length === 0) {
      const completedItems = Object.values(batchStatuses).filter(
        (s) => s.status === 'completed' && s.blob,
      )
      if (completedItems.length === 0) {
        showToast('No completed reels to save.')
        return
      }
      sourceResults = completedItems.map((s) => ({
        item: s.item,
        blob: s.blob!,
        caption: s.caption || '',
        verses: s.verses || [],
        durationMs: s.durationMs,
      }))
    }

    const primarySurah = sourceResults[0]?.verses?.[0]?.surah || sourceResults[0]?.item.surah || 1
    const surahMeta = SURAHS_INDEX.find((s) => s.number === primarySurah)
    const primarySurahName = sourceResults[0]?.verses?.[0]?.surahName || surahMeta?.englishName || 'quran'
    const dateStr = new Date().toISOString().slice(0, 10).replace(/-/g, '')
    const packFolderName =
      customPackName ||
      lastPackFolderName ||
      `quran_pack_${getSurahSlug(primarySurah, primarySurahName)}_${dateStr}_${Date.now().toString().slice(-4)}`
    setLastPackFolderName(packFolderName)

    const { manifestContent, files } = prepareBatchManifestAndFiles(sourceResults, manifestFormat)

    setIsSavingToServer(true)
    setServerSaveProgressText(`Initializing disk upload (${files.length} reels)...`)

    try {
      const res = await saveBulkPackToServer(
        packFolderName,
        files,
        manifestContent,
        (_percent, info) => {
          if (info?.statusText) {
            setServerSaveProgressText(info.statusText)
          }
        },
      )

      const cmd = buildUploaderCliCommand({
        folderPath: res.folderPath,
        manifestPath: res.manifestPath,
        template: cliTemplate,
      })

      setServerSaveStatus({
        saved: res.success,
        folderPath: res.folderPath,
        manifestPath: res.manifestPath,
        cliCommand: cmd,
        error: res.error,
      })

      if (res.success) {
        showToast(`💾 Saved ${files.length} reels + manifest.json to ${res.folderPath}`)

        // Seamless integration: Automatically populate Publishing Queue
        if (sourceResults.length > 0 && studio?.addReels) {
          const assignedPlatforms: ('facebook' | 'instagram' | 'tiktok' | 'youtube')[] =
            targetPlatform === 'all'
              ? ['facebook', 'instagram', 'youtube', 'tiktok']
              : [targetPlatform]

          const defaultPageIds = studio.pages && studio.pages.length > 0 ? [studio.pages[0].id] : []
          const assignedPageIds = selectedChannelId
            ? [selectedChannelId]
            : defaultPageIds

          const socialCreditTag = copyrightText.trim()
            ? targetPlatform === 'youtube'
              ? `\n\n▶ Subscribe: ${copyrightText}`
              : targetPlatform === 'instagram' || targetPlatform === 'tiktok'
                ? `\n\n✨ Follow ${copyrightText}`
                : `\n\n© ${copyrightText}`
            : ''

          const defaultHashtags = targetPlatform === 'youtube'
            ? ['#Shorts', '#Quran', '#QuranShorts', '#Tilawah']
            : ['#Quran', '#IslamicReels', '#Tilawah', '#Ajr']

          const newReels = sourceResults.map((resItem, idx) => {
            const v0 = resItem.verses[0]
            const vLast = resItem.verses[resItem.verses.length - 1]
            const surahNum = v0?.surah || resItem.item.surah || 1
            const surahMeta = SURAHS_INDEX.find((s) => s.number === surahNum)
            const surahName = v0?.surahName || surahMeta?.englishName || 'Quran'
            const ayahRange = resItem.verses.length > 1 ? `${v0?.ayat || 1} - ${vLast?.ayat || 1}` : `${v0?.ayat || 1}`
            const durationSec = Math.round((resItem.durationMs || 30000) / 1000)
            const sizeMb = resItem.blob ? Number((resItem.blob.size / (1024 * 1024)).toFixed(1)) : 32.5
            const filename = `${resItem.item.title.replace(/[\s/\\?%*:|"<>]+/g, '_').toLowerCase()}.mp4`

            return {
              id: `bulk-${packFolderName}-${idx}`,
              filename,
              title: resItem.item.title,
              surahNumber: surahNum,
              surahName,
              ayahRange,
              reciterName: bulkReciterId.split('-')[0].replace('_', ' '),
              durationSeconds: durationSec,
              resolution: '1080x1920',
              fps: 60,
              codec: 'H.264 (MP4)',
              fileSizeMb: sizeMb,
              status: 'READY' as const,
              uploadProgress: 0,
              captionArabic: resItem.verses.map((v) => v.arabic).join(' ۝ '),
              captionEnglish: (resItem.caption || resItem.verses.map((v) => v.translation).join(' ')) + socialCreditTag,
              hashtags: [`#Surah${surahName.replace(/[^a-zA-Z0-9]/g, '')}`, ...defaultHashtags],
              targetPageIds: assignedPageIds,
              targetPlatforms: assignedPlatforms,
              audioLufs: -14.0,
              audioNormalized: true,
              videoValid: true,
              resolutionValid: true,
              durationValid: true,
              videoFile: resItem.blob,
              videoUrl: URL.createObjectURL(resItem.blob),
              batchName: packFolderName,
              createdAt: new Date().toISOString(),
            }
          })
          studio.addReels(newReels)
          // Lock selection exclusively to newly generated batch
          const newIds = newReels.map((r) => r.id)
          studio.setSelectedReelIds(newIds)
        }
      } else {
        showToast(`⚠️ Server save incomplete: ${res.error || 'Check server logs'}`)
      }
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Server disk save failed'
      showToast(`⚠️ Server save failed: ${message}`)
      setServerSaveStatus((prev) => ({
        saved: false,
        folderPath: prev?.folderPath || `exports/${packFolderName}`,
        manifestPath: prev?.manifestPath,
        cliCommand: prev?.cliCommand,
        error: message,
      }))
    } finally {
      setIsSavingToServer(false)
      setServerSaveProgressText('')
    }
  }

  // Cancel batch
  const handleCancelBatch = () => {
    isCancelledRef.current = true
    setIsProcessing(false)
    showToast('Batch processing stopped.')
  }

  // Download entire batch as ZIP
  const handleDownloadZip = async () => {
    const completedItems = Object.values(batchStatuses).filter(
      (s) => s.status === 'completed' && s.blob,
    )

    if (completedItems.length === 0) {
      showToast('No completed reels to package.')
      return
    }

    setZipProgress(5)
    try {
      const zipPayload = completedItems.map((s) => ({
        item: s.item,
        blob: s.blob!,
        caption: s.caption || '',
        verses: s.verses || [],
        durationMs: s.durationMs,
      }))

      const zipBlob = await createBatchZip(zipPayload, {
        manifestFormat,
        onZipProgress: (pct) => {
          setZipProgress(pct)
        },
      })

      await downloadBatchZip(zipBlob, 'quran_reels_pack.zip')
      showToast('📦 Batch ZIP (Format 1: Master manifest.json) saved successfully!')
      setZipDownloaded(true)
    } catch (err) {
      console.error('ZIP generation failed:', err)
      showToast('Failed to create ZIP package.')
    } finally {
      setZipProgress(null)
    }
  }

  // Download individual MP4
  const handleDownloadSingle = async (status: BatchItemStatus) => {
    if (!status.blob) return
    const ext = status.blob.type.includes('mp4') ? 'mp4' : 'webm'
    const safeTitle = status.item.title.replace(/[^a-zA-Z0-9_-]/g, '_')
    const filename = `${safeTitle}.${ext}`
    const result = await saveAndDownloadBlob(status.blob, filename, {
      title: status.item.title,
      text: status.caption || '',
      dialogTitle: 'Save / Share Bulk Reel Video',
    })
    showToast(`🎉 ${result.message}`)
  }

  // Copy caption
  const handleCopyCaption = (caption?: string) => {
    if (!caption) return
    navigator.clipboard.writeText(caption).then(() => {
      showToast('📋 Social caption & hashtags copied to clipboard!')
    })
  }

  // Share individual reel
  const handleShareSingle = async (status: BatchItemStatus) => {
    if (!status.blob) return
    const safeTitle = status.item.title.replace(/[^a-zA-Z0-9_-]/g, '_')
    const res = await shareReelVideo({
      blob: status.blob,
      filename: `${safeTitle}.mp4`,
      verses: [],
      reciterName: undefined,
    })
    showToast(res.message)
  }

  if (!isOpen) return null

  const selectedCount = selectedItemIds.size
  const completedCount = Object.values(batchStatuses).filter((s) => s.status === 'completed').length

  return (
    <div className={embedded ? 'bulk-embedded-wrapper' : 'modal-overlay'} onClick={embedded ? undefined : onClose}>
      <div className={`bulk-modal-dialog ${embedded ? 'embedded-view' : ''}`} onClick={(e) => e.stopPropagation()}>
        {/* Modal Header */}
        <div className="bulk-modal-header">
          <div className="bulk-header-left">
            <h2 className="bulk-modal-title">
              <span className="bulk-title-icon">📦</span> Bulk Reel Studio (إنشاء جماعي)
            </h2>
            <p className="bulk-modal-sub">
              Generate entire Surah series, 30-day packs, or thematic collections in 1080p MP4 with automatic ZIP packaging
            </p>
          </div>
          <button
            type="button"
            className="bulk-close-btn"
            onClick={onClose}
            title="Close Bulk Studio"
          >
            ✕
          </button>
        </div>

        {/* Tab Navigation */}
        <div className="bulk-tabs-bar">
          <button
            type="button"
            className={`bulk-tab-btn ${activeTab === 'surah' ? 'active' : ''}`}
            onClick={() => setActiveTab('surah')}
          >
            📖 Whole Surah Split
          </button>
          <button
            type="button"
            className={`bulk-tab-btn ${activeTab === 'ramadan' ? 'active' : ''}`}
            onClick={() => setActiveTab('ramadan')}
          >
            🌙 30-Day Daily Pack
          </button>
          <button
            type="button"
            className={`bulk-tab-btn ${activeTab === 'themes' ? 'active' : ''}`}
            onClick={() => setActiveTab('themes')}
          >
            🌟 Thematic Collections
          </button>
          <button
            type="button"
            className={`bulk-tab-btn ${activeTab === 'custom' ? 'active' : ''}`}
            onClick={() => setActiveTab('custom')}
          >
            📝 Custom Verse List
          </button>
        </div>

        {/* Scrollable Modal Body Container */}
        <div className="bulk-modal-body">
          {/* Tab Content & Config Section */}
          <div className="bulk-config-section">
            {/* TAB 1: Surah Splitter */}
            {activeTab === 'surah' && (
              <div className="bulk-tab-content">
                {/* Popular Surahs Quick Picks */}
                <div className="bulk-quick-pick-section">
                  <span className="bulk-quick-title">⭐ Quick Pick Popular Surahs:</span>
                  <div className="bulk-quick-surahs-row">
                    {POPULAR_SURAH_PICKS.map((p) => (
                      <button
                        key={p.number}
                        type="button"
                        className={`bulk-quick-surah-chip ${selectedSurah === p.number ? 'active' : ''}`}
                        onClick={() => setSelectedSurah(p.number)}
                      >
                        <span className="chip-icon">{p.icon}</span>
                        <span className="chip-name">{p.name}</span>
                        <span className="chip-arabic">{p.arabic}</span>
                      </button>
                    ))}
                  </div>
                </div>

                <div className="bulk-form-row">
                  <label className="bulk-form-group flex-2">
                    <span className="bulk-label-text">Select Surah (1–114)</span>
                    <select
                      className="bulk-select"
                      value={selectedSurah}
                      onChange={(e) => setSelectedSurah(Number(e.target.value))}
                    >
                      {SURAHS_INDEX.map((s) => (
                        <option key={s.number} value={s.number}>
                          {s.number}. {s.englishName} ({s.name}) — {s.totalAyahs} Ayahs
                        </option>
                      ))}
                    </select>
                  </label>

                  <div className="bulk-form-group flex-2">
                    <div className="bulk-label-row">
                      <span className="bulk-label-text">Verse Range to Split</span>
                      <span className="bulk-label-dur-hint">
                        Total: {Math.max(1, (surahEndAyat || currentSurahMeta?.totalAyahs || 1) - (surahStartAyat || 1) + 1)} Ayahs
                      </span>
                    </div>
                    <div className="bulk-range-inputs">
                      <div className="range-field">
                        <span className="range-label">From:</span>
                        <input
                          type="number"
                          className="bulk-number-input"
                          min={1}
                          max={currentSurahMeta?.totalAyahs || 286}
                          value={surahStartAyat}
                          onChange={(e) => setSurahStartAyat(Math.max(1, Number(e.target.value)))}
                        />
                      </div>
                      <span className="range-sep">→</span>
                      <div className="range-field">
                        <span className="range-label">To:</span>
                        <input
                          type="number"
                          className="bulk-number-input"
                          min={surahStartAyat}
                          max={currentSurahMeta?.totalAyahs || 286}
                          value={surahEndAyat}
                          onChange={(e) =>
                            setSurahEndAyat(
                              Math.min(
                                currentSurahMeta?.totalAyahs || 286,
                                Math.max(surahStartAyat, Number(e.target.value)),
                              ),
                            )
                          }
                        />
                      </div>
                      <button
                        type="button"
                        className="btn btn-xs bulk-reset-range-btn"
                        onClick={() => {
                          setSurahStartAyat(1)
                          setSurahEndAyat(currentSurahMeta?.totalAyahs || 30)
                        }}
                        title="Reset to entire Surah"
                      >
                        All
                      </button>
                    </div>
                  </div>
                </div>

                <div className="bulk-form-row">
                  <label className="bulk-form-group">
                    <div className="bulk-label-row">
                      <span className="bulk-label-text">Ayahs Per Reel (Chunk Size)</span>
                      <span className="bulk-label-dur-hint">⚡ Adjust to control reel pacing</span>
                    </div>
                    <div className="bulk-chunk-chips">
                      {[1, 2, 3, 5, 7, 10].map((size) => (
                        <button
                          key={size}
                          type="button"
                          className={`chip ${chunkSize === size ? 'active' : ''}`}
                          onClick={() => setChunkSize(size)}
                        >
                          <span className="chip-count">{size} {size === 1 ? 'Ayah' : 'Ayahs'}</span>
                          <span className="chip-dur">({getChunkEstimate(size)})</span>
                        </button>
                      ))}
                    </div>
                  </label>
                </div>
              </div>
            )}

            {/* TAB 2: Ramadan 30-Day Pack */}
            {activeTab === 'ramadan' && (
              <div className="bulk-tab-content">
                <div className="bulk-preset-banner">
                  <div className="preset-banner-icon">🌙</div>
                  <div className="preset-banner-info">
                    <h4 className="preset-banner-title">{RAMADAN_30_DAYS_PACK.title} ({RAMADAN_30_DAYS_PACK.arabicTitle})</h4>
                    <p className="preset-banner-desc">{RAMADAN_30_DAYS_PACK.description}</p>
                    <div className="preset-banner-meta-row">
                      <span className="preset-banner-badge">30 Curated Reels Ready</span>
                      <span className="preset-dur-badge">⏱️ Est. ~14m Total (~28s avg)</span>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* TAB 3: Thematic Collections */}
            {activeTab === 'themes' && (
              <div className="bulk-tab-content">
                {/* Category Filter Chips */}
                <div className="bulk-category-chips">
                  {THEME_CATEGORIES.map((cat) => (
                    <button
                      key={cat.id}
                      type="button"
                      className={`bulk-cat-chip ${themeCategory === cat.id ? 'active' : ''}`}
                      onClick={() => setThemeCategory(cat.id)}
                    >
                      <span>{cat.icon}</span> {cat.label}
                    </button>
                  ))}
                </div>

                <div className="bulk-theme-cards">
                  {filteredThemes.map((p) => {
                    const packTotalSec = p.items.reduce(
                      (acc, item) =>
                        acc +
                        estimateBulkItemDurationSeconds(
                          item,
                          bulkReciterId,
                          baseConfig.text?.ayahPauseDelay ?? 0.5,
                        ),
                      0,
                    )
                    return (
                      <div
                        key={p.id}
                        className={`bulk-theme-card ${selectedThemeId === p.id ? 'active' : ''}`}
                        onClick={() => setSelectedThemeId(p.id)}
                      >
                        <span className="theme-card-icon">{p.icon}</span>
                        <div className="theme-card-body">
                          <h4 className="theme-card-title">{p.title}</h4>
                          {p.arabicTitle && <span className="theme-card-arabic">{p.arabicTitle}</span>}
                          <p className="theme-card-desc">{p.description}</p>
                          <div className="theme-card-meta-row">
                            <span className="theme-card-count">{p.items.length} Reels</span>
                            <span className="theme-card-dur">
                              ⏱️ {formatTotalBatchEstimate(packTotalSec)}
                            </span>
                          </div>
                        </div>
                      </div>
                    )
                  })}
                </div>
              </div>
            )}

            {/* TAB 4: Custom Verse List */}
            {activeTab === 'custom' && (
              <div className="bulk-tab-content">
                {/* Quick Add Templates */}
                <div className="bulk-quick-templates-section">
                  <span className="bulk-quick-title">✨ 1-Click Common Passages & Duas:</span>
                  <div className="bulk-quick-template-chips">
                    {QUICK_AYAH_TEMPLATES.map((tmpl, tIdx) => (
                      <button
                        key={tIdx}
                        type="button"
                        className="bulk-template-chip"
                        onClick={() => handleAddTemplate(tmpl.code)}
                        title={`Click to add ${tmpl.label}`}
                      >
                        + {tmpl.label}
                      </button>
                    ))}
                  </div>
                </div>

                <label className="bulk-form-group">
                  <span className="bulk-label-text">
                    Enter Surah:Ayah Ranges (Separated by commas or newlines)
                  </span>
                  <textarea
                    className="bulk-textarea"
                    rows={4}
                    value={customTextInput}
                    onChange={(e) => setCustomTextInput(e.target.value)}
                    placeholder="e.g. 2:255, 3:18-19, 18:1-5, 55:1-13, 67:1-5"
                  />
                  <span className="bulk-hint">
                    Formats: <code>2:255</code> (single), <code>18:1-5</code> (range), <code>55:1..13</code>
                  </span>
                </label>
              </div>
            )}

            {/* Scene Strategy Bar */}
            <div className="bulk-strategy-row">
              <div className="strategy-label">
                <span className="strategy-icon">🎨</span> Scene Strategy:
              </div>
              <div className="strategy-buttons">
                <button
                  type="button"
                  className={`strategy-btn ${bgStrategy === 'random-scenes' ? 'active' : ''}`}
                  onClick={() => setBgStrategy('random-scenes')}
                  title="100% Random selection across all local videos, stock video loops, and 4K wallpapers"
                >
                  🎲 100% Random Scenes
                </button>
                <button
                  type="button"
                  className={`strategy-btn ${bgStrategy === 'random-videos' ? 'active' : ''}`}
                  onClick={() => setBgStrategy('random-videos')}
                  title="100% Random cinematic video loops"
                >
                  🎬 100% Random Videos
                </button>
                <button
                  type="button"
                  className={`strategy-btn ${bgStrategy === 'random-wallpapers' ? 'active' : ''}`}
                  onClick={() => setBgStrategy('random-wallpapers')}
                  title="100% Random 4K wallpapers across all categories"
                >
                  📸 100% Random Wallpapers
                </button>
                <button
                  type="button"
                  className={`strategy-btn ${bgStrategy === 'cycle-wallpapers' ? 'active' : ''}`}
                  onClick={() => setBgStrategy('cycle-wallpapers')}
                  title="Cycle sequentially through 4K wallpapers"
                >
                  🔄 Cycle Wallpapers
                </button>
                <button
                  type="button"
                  className={`strategy-btn ${bgStrategy === 'cycle-videos' ? 'active' : ''}`}
                  onClick={() => setBgStrategy('cycle-videos')}
                  title="Cycle sequentially through video loops"
                >
                  🔄 Cycle Videos
                </button>
                <button
                  type="button"
                  className={`strategy-btn ${bgStrategy === 'current' ? 'active' : ''}`}
                  onClick={() => setBgStrategy('current')}
                  title="Keep current media from preview canvas"
                >
                  🖼️ Keep Current Media
                </button>
              </div>
            </div>

            {/* Reciter (Qari) Selection Strategy Bar */}
            <div className="bulk-strategy-row">
              <div className="strategy-label">
                <span className="strategy-icon">🎙️</span> Reciter (Qari):
              </div>
              <div className="strategy-buttons">
                <button
                  type="button"
                  className={`strategy-btn ${reciterStrategy === 'selected' ? 'active' : ''}`}
                  onClick={() => setReciterStrategy('selected')}
                >
                  🎙️ Specific Qari
                </button>
                <button
                  type="button"
                  className={`strategy-btn ${reciterStrategy === 'shuffle' ? 'active' : ''}`}
                  onClick={() => setReciterStrategy('shuffle')}
                >
                  🔀 Auto-Shuffle Top Qaris
                </button>
              </div>
            </div>

            {/* Qari Selector Dropdown (When Specific Reciter is Active) */}
            {reciterStrategy === 'selected' && (
              <div className="bulk-reciter-dropdown-box">
                <label className="bulk-form-group">
                  <span className="bulk-label-text">Choose Qari For Batch</span>
                  <select
                    className="bulk-select bulk-qari-select"
                    value={bulkReciterId}
                    onChange={(e) => setBulkReciterId(e.target.value)}
                  >
                    <optgroup label="🌟 Most Popular & Celebrated">
                      {groupedReciters.popular.map((r) => (
                        <option key={r.id} value={r.id}>
                          {r.name} {r.arabicName ? `(${r.arabicName})` : ''}
                        </option>
                      ))}
                    </optgroup>
                    <optgroup label="🕋 Haramain Imams (Makkah & Madinah)">
                      {groupedReciters.haramain.map((r) => (
                        <option key={r.id} value={r.id}>
                          {r.name} {r.arabicName ? `(${r.arabicName})` : ''}
                        </option>
                      ))}
                    </optgroup>
                    <optgroup label="📜 Golden Age Classical Masters">
                      {groupedReciters.goldenAge.map((r) => (
                        <option key={r.id} value={r.id}>
                          {r.name} {r.arabicName ? `(${r.arabicName})` : ''}
                        </option>
                      ))}
                    </optgroup>
                    <optgroup label="✨ Mujawwad & Maqamat">
                      {groupedReciters.mujawwad.map((r) => (
                        <option key={r.id} value={r.id}>
                          {r.name} {r.arabicName ? `(${r.arabicName})` : ''}
                        </option>
                      ))}
                    </optgroup>
                    <optgroup label="🌍 Warsh & African Qira'at">
                      {groupedReciters.warsh.map((r) => (
                        <option key={r.id} value={r.id}>
                          {r.name} {r.arabicName ? `(${r.arabicName})` : ''}
                        </option>
                      ))}
                    </optgroup>
                  </select>
                </label>
              </div>
            )}

            {/* Target Destination Strategy Row */}
            <div className="bulk-strategy-row">
              <div className="strategy-label">
                <span className="strategy-icon">🎯</span> Destination:
              </div>
              <div className="strategy-buttons">
                <button
                  type="button"
                  className={`strategy-btn ${targetPlatform === 'youtube' ? 'active' : ''}`}
                  onClick={() => setTargetPlatform('youtube')}
                  title="YouTube Shorts (9:16 vertical)"
                >
                  🔴 YouTube Shorts
                </button>
                <button
                  type="button"
                  className={`strategy-btn ${targetPlatform === 'instagram' ? 'active' : ''}`}
                  onClick={() => setTargetPlatform('instagram')}
                  title="Instagram Reels"
                >
                  📸 Instagram Reels
                </button>
                <button
                  type="button"
                  className={`strategy-btn ${targetPlatform === 'facebook' ? 'active' : ''}`}
                  onClick={() => setTargetPlatform('facebook')}
                  title="Facebook Reels"
                >
                  📘 Facebook Reels
                </button>
                <button
                  type="button"
                  className={`strategy-btn ${targetPlatform === 'tiktok' ? 'active' : ''}`}
                  onClick={() => setTargetPlatform('tiktok')}
                  title="TikTok Feed"
                >
                  🎵 TikTok
                </button>
                <button
                  type="button"
                  className={`strategy-btn ${targetPlatform === 'all' ? 'active' : ''}`}
                  onClick={() => setTargetPlatform('all')}
                  title="Multi-channel broadcast (all connected accounts)"
                >
                  🌐 All Platforms
                </button>
              </div>
            </div>

            {/* Channel Selection & Copyright Branding Box */}
            <div className="bulk-branding-box">
              <div className="bulk-branding-grid">
                <label className="bulk-form-group">
                  <span className="bulk-label-text">
                    Target Channel / Page
                  </span>
                  <select
                    className="bulk-select"
                    value={selectedChannelId}
                    onChange={(e) => handleSelectChannel(e.target.value)}
                  >
                    <option value="">Custom Handle / Generic Brand</option>
                    {targetPlatform === 'youtube' &&
                      (studio?.youtubeChannels || []).map((ch) => (
                        <option key={ch.id} value={ch.id}>
                          ▶ {ch.title} ({ch.handle || '@channel'})
                        </option>
                      ))}
                    {targetPlatform === 'instagram' &&
                      (studio?.pages || [])
                        .filter((p) => p.instagramBusinessAccount)
                        .map((p) => (
                          <option key={p.id} value={p.id}>
                            📷 @{p.instagramBusinessAccount?.username} ({p.name})
                          </option>
                        ))}
                    {targetPlatform === 'facebook' &&
                      (studio?.pages || []).map((p) => (
                        <option key={p.id} value={p.id}>
                          📘 {p.name} ({p.handle})
                        </option>
                      ))}
                    {targetPlatform === 'tiktok' &&
                      (studio?.tiktokAccounts || []).map((t) => (
                        <option key={t.id} value={t.id}>
                          🎵 @{t.username} ({t.displayName})
                        </option>
                      ))}
                    {targetPlatform === 'all' && (
                      <>
                        <optgroup label="YouTube Channels">
                          {(studio?.youtubeChannels || []).map((ch) => (
                            <option key={ch.id} value={ch.id}>
                              ▶ {ch.title}
                            </option>
                          ))}
                        </optgroup>
                        <optgroup label="Facebook & Instagram Pages">
                          {(studio?.pages || []).map((p) => (
                            <option key={p.id} value={p.id}>
                              📘 {p.name}
                            </option>
                          ))}
                        </optgroup>
                      </>
                    )}
                  </select>
                </label>

                <label className="bulk-form-group">
                  <span className="bulk-label-text">
                    Watermark Handle / Page Name
                  </span>
                  <input
                    type="text"
                    className="bulk-input"
                    value={copyrightText}
                    onChange={(e) => setCopyrightText(e.target.value)}
                    placeholder="e.g. @daily_quran or Channel Name"
                  />
                </label>
              </div>

              {/* Watermark Toggle and Details */}
              <div className="bulk-branding-controls">
                <label className="bulk-checkbox-label">
                  <input
                    type="checkbox"
                    checked={embedCopyright}
                    onChange={(e) => setEmbedCopyright(e.target.checked)}
                  />
                  <span>
                    <strong>Embed Platform Watermark on Reels</strong>
                    <span className="bulk-subtext"> (Burns watermark handle onto video canvas at bottom)</span>
                  </span>
                </label>

                {embedCopyright && (
                  <div className="bulk-branding-options">
                    <label className="bulk-inline-field">
                      <span>Watermark Icon:</span>
                      <select
                        value={copyrightIcon}
                        onChange={(e) => setCopyrightIcon(e.target.value as any)}
                        className="bulk-select-sm"
                      >
                        <option value="youtube">YouTube (▶)</option>
                        <option value="instagram">Instagram (@)</option>
                        <option value="tiktok">TikTok (@)</option>
                        <option value="copyright">Copyright (©)</option>
                        <option value="none">Text Only</option>
                      </select>
                    </label>

                    <label className="bulk-inline-field">
                      <span>Opacity:</span>
                      <input
                        type="range"
                        min={0.3}
                        max={1.0}
                        step={0.05}
                        value={copyrightOpacity}
                        onChange={(e) => setCopyrightOpacity(Number(e.target.value))}
                        className="bulk-slider"
                      />
                      <span className="bulk-val-tag">{Math.round(copyrightOpacity * 100)}%</span>
                    </label>

                    <label className="bulk-inline-field">
                      <span>Size:</span>
                      <input
                        type="range"
                        min={18}
                        max={42}
                        step={2}
                        value={copyrightFontSize}
                        onChange={(e) => setCopyrightFontSize(Number(e.target.value))}
                        className="bulk-slider"
                      />
                      <span className="bulk-val-tag">{copyrightFontSize}px</span>
                    </label>

                    {/* Live Preview Badge */}
                    <div className="bulk-watermark-preview-pill">
                      <span className="preview-label">Live Video Badge:</span>
                      <span
                        className="preview-badge"
                        style={{
                          opacity: copyrightOpacity,
                          fontSize: `${Math.round(copyrightFontSize * 0.55)}px`,
                        }}
                      >
                        {copyrightIcon === 'youtube' && '▶ '}
                        {copyrightIcon === 'instagram' && !copyrightText.startsWith('@') && '@'}
                        {copyrightIcon === 'tiktok' && !copyrightText.startsWith('@') && '@'}
                        {copyrightIcon === 'copyright' && !copyrightText.startsWith('©') && '© '}
                        {copyrightText || 'Your Brand'}
                      </span>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Live Batch Queue Dashboard */}
          <div className="bulk-queue-header">
            <div className="queue-header-left">
              <h3 className="queue-title">
                Reel Queue <span className="queue-count">({selectedCount} / {queue.length} selected)</span>
              </h3>
              <span
                className="queue-total-estimate-pill"
                title="Estimated total batch playback length before rendering"
              >
                ⏳ Est. Batch Duration: {formatTotalBatchEstimate(totalEstimatedSeconds)}
              </span>
            </div>
            <div className="queue-header-right">
              <button
                type="button"
                className="btn btn-xs btn-randomize-scenes"
                onClick={handleRandomizeAllScenes}
                title="Shuffle and randomly assign 100% unique scenes to all queued reels"
              >
                🎲 Randomize All Scenes
              </button>
              {queue.some((it) => it.backgroundUrl) && (
                <button
                  type="button"
                  className="btn btn-xs"
                  onClick={handleResetAllScenes}
                  title="Reset all assigned scenes back to dynamic auto-random"
                >
                  Reset Scenes
                </button>
              )}
              <button type="button" className="btn btn-xs" onClick={toggleSelectAll}>
                {selectedItemIds.size === queue.length ? 'Deselect All' : 'Select All'}
              </button>
            </div>
          </div>

          {/* Overall Progress Meter (When Processing) */}
          {isProcessing && (
            <div className="bulk-overall-progress-card">
              <div className="overall-progress-header">
                <span className="overall-progress-title">
                  <span className="reciter-download-spinner" /> Generating Batch: Reel {currentQueueIndex + 1} of {selectedCount}
                  {completedCount > 0 && (
                    <span className="overall-batch-dur-pill">
                      · {formatDurationSecsDetailed(Object.values(batchStatuses).reduce((acc, s) => acc + (s.durationMs || 0), 0))} generated
                    </span>
                  )}
                </span>
                <span className="overall-progress-pct">{overallPercent}%</span>
              </div>
              <div className="overall-progress-track">
                <div className="overall-progress-fill" style={{ width: `${overallPercent}%` }} />
              </div>
            </div>
          )}

          {/* Queue Items List */}
          <div className="bulk-queue-list">
            {queue.map((item, idx) => {
              const statusObj = batchStatuses[item.id]
              const isSelected = selectedItemIds.has(item.id)
              const isCurrent = isProcessing && currentQueueIndex === idx
              const itemEstimate = estimatedDurations[item.id]

              return (
                <div
                  key={item.id}
                  className={`queue-item-card ${isCurrent ? 'current' : ''} ${statusObj?.status === 'completed' ? 'completed' : ''}`}
                >
                  <div className="queue-item-left">
                    <input
                      type="checkbox"
                      checked={isSelected}
                      onChange={() => toggleSelectItem(item.id)}
                      disabled={isProcessing}
                      className="queue-checkbox"
                    />
                    <div className="queue-item-index">#{idx + 1}</div>
                    <div className="queue-item-meta">
                      <h4 className="queue-item-title">{item.title}</h4>
                      <div className="queue-item-sub-row">
                        <span className="queue-item-sub">
                          Surah {item.surah} · {item.count} {item.count === 1 ? 'Ayah' : 'Ayahs'} {item.theme ? `· ${item.theme}` : ''}
                        </span>
                        <span className="queue-reciter-tag">
                          🎙️ {getItemReciterName(item, idx)}
                        </span>
                        <span
                          className="queue-scene-tag"
                          title={item.backgroundTitle ? `Assigned scene: ${item.backgroundTitle}` : 'Auto-selected scene'}
                        >
                          {item.backgroundTitle ? (
                            <>
                              {item.backgroundType === 'video' ? '🎬' : '📸'} {item.backgroundTitle}
                            </>
                          ) : (
                            <>
                              {bgStrategy === 'random-scenes' && '🎲 100% Random Scene'}
                              {bgStrategy === 'random-videos' && '🎬 100% Random Video'}
                              {bgStrategy === 'random-wallpapers' && '📸 100% Random Wallpaper'}
                              {bgStrategy === 'cycle-wallpapers' && `🔄 Cycle Wallpaper #${(idx % 12) + 1}`}
                              {bgStrategy === 'cycle-videos' && `🔄 Cycle Video #${(idx % 8) + 1}`}
                              {bgStrategy === 'current' && '🖼️ Current Media'}
                            </>
                          )}
                        </span>
                        {statusObj?.durationMs ? (
                          <span
                            className="queue-duration-badge completed"
                            title={`Exact Rendered Duration: ${(statusObj.durationMs / 1000).toFixed(1)} seconds`}
                          >
                            ⏱️ {formatDurationMs(statusObj.durationMs)} ({(statusObj.durationMs / 1000).toFixed(1)}s)
                          </span>
                        ) : (
                          <span
                            className={`queue-duration-badge estimate ${itemEstimate?.category.cssClass || 'short'}`}
                            title={`${itemEstimate?.category.tooltip || 'Estimated duration before generation'} — adjust chunk size to change`}
                          >
                            ⏱️ {itemEstimate?.formatted || '~15s'}
                            {itemEstimate && (
                              <span className="duration-platform-tag">
                                {itemEstimate.category.badgeText}
                              </span>
                            )}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="queue-item-right">
                    {/* Per-Reel Scene Customizer */}
                    {!isProcessing && statusObj?.status !== 'completed' && (
                      <div className="queue-scene-control-group">
                        <select
                          className="queue-item-scene-select"
                          value={item.backgroundUrl || ''}
                          onChange={(e) => updateItemScene(item.id, e.target.value)}
                          title="Select specific scene or keep 100% random"
                        >
                          <option value="">
                            🎲 (100% Random {bgStrategy === 'random-videos' ? 'Video' : bgStrategy === 'random-wallpapers' ? 'Wallpaper' : 'Scene'})
                          </option>
                          {availableVideos.length > 0 && (
                            <optgroup label="🎬 Video Loops">
                              {availableVideos.map((v) => (
                                <option key={v.full} value={v.full}>
                                  🎬 {v.title}
                                </option>
                              ))}
                            </optgroup>
                          )}
                          {localImages.length > 0 && (
                            <optgroup label="📁 Local Uploads">
                              {localImages.map((img) => (
                                <option key={img.full} value={img.full}>
                                  📁 {img.title}
                                </option>
                              ))}
                            </optgroup>
                          )}
                          <optgroup label="📸 4K Wallpapers">
                            {popularWallpapers.map((p) => (
                              <option key={p.full} value={p.full}>
                                📸 {p.title}
                              </option>
                            ))}
                          </optgroup>
                        </select>
                        <button
                          type="button"
                          className="queue-scene-reroll-btn"
                          onClick={() => randomizeSingleItemScene(item.id)}
                          title="Reroll a random scene for this reel"
                        >
                          🎲
                        </button>
                      </div>
                    )}

                    {/* Per-Reel Reciter Customizer */}
                    {!isProcessing && statusObj?.status !== 'completed' && (
                      <select
                        className="queue-item-reciter-select"
                        value={item.reciterId || ''}
                        onChange={(e) => updateItemReciter(item.id, e.target.value)}
                        title="Customize reciter for this reel"
                      >
                        <option value="">(Default: {getItemReciterName(item, idx)})</option>
                        {ALL_RECITERS.map((r) => (
                          <option key={r.id} value={r.id}>
                            {r.name.split(' (')[0]}
                          </option>
                        ))}
                      </select>
                    )}
                    {/* Status Indicator */}
                    {statusObj ? (
                      <div className="queue-status-block">
                        {statusObj.status === 'loading' && (
                          <span className="queue-badge loading">
                            <span className="spinner" /> {statusObj.message}
                          </span>
                        )}
                        {statusObj.status === 'rendering' && (
                          <div className="queue-render-mini">
                            <span className="queue-badge rendering">
                              🎬 {statusObj.message.includes('(') ? statusObj.message.split('(')[1].split(')')[0] : ''} {statusObj.progress}%
                            </span>
                          </div>
                        )}
                        {statusObj.status === 'completed' && (
                          <div className="queue-actions-row">
                            <button
                              type="button"
                              className="queue-action-btn"
                              onClick={() => statusObj.videoUrl && setPreviewVideoUrl(statusObj.videoUrl)}
                              title="Preview Video"
                            >
                              ▶
                            </button>
                            <button
                              type="button"
                              className="queue-action-btn"
                              onClick={() => handleDownloadSingle(statusObj)}
                              title="Download MP4"
                            >
                              💾
                            </button>
                            <button
                              type="button"
                              className="queue-action-btn"
                              onClick={() => handleCopyCaption(statusObj.caption)}
                              title="Copy Social Caption"
                            >
                              📋
                            </button>
                            <button
                              type="button"
                              className="queue-action-btn"
                              onClick={() => handleShareSingle(statusObj)}
                              title="Share Reel"
                            >
                              📲
                            </button>
                          </div>
                        )}
                        {statusObj.status === 'error' && (
                          <span className="queue-badge error">❌ Failed</span>
                        )}
                      </div>
                    ) : (
                      <span className="queue-badge queued">Ready</span>
                    )}
                  </div>
                </div>
              )
            })}
          </div>
        </div>

        {/* ── Cloud & CLI Uploader Hub (Format 1 Master manifest.json) ── */}
        {completedCount > 0 && (
          <div className="bulk-uploader-hub-card">
            <div className="hub-header">
              <div className="hub-title">
                <span className="hub-icon">🚀</span>
                <div>
                  <h4>
                    Cloud &amp; CLI Uploader Hub
                    {isSavingToServer ? (
                      <span style={{ fontSize: '0.74rem', color: '#fbbf24', fontWeight: 500, marginLeft: '8px' }}>
                        💾 {serverSaveProgressText || `Saving to server disk (${completedCount} reels + manifest.json)…`}
                      </span>
                    ) : serverSaveStatus?.saved ? (
                      <span style={{ fontSize: '0.74rem', color: '#34d399', fontWeight: 500, marginLeft: '8px' }}>
                        ✅ Saved on Server Disk (Format 1: Master manifest.json)
                      </span>
                    ) : serverSaveStatus?.error ? (
                      <span style={{ fontSize: '0.74rem', color: '#f87171', fontWeight: 500, marginLeft: '8px' }}>
                        ⚠️ Save Incomplete: {serverSaveStatus.error}
                      </span>
                    ) : null}
                  </h4>
                  <p className="hub-subtitle">
                    Exported reels sit directly in the pack directory alongside <code>manifest.json</code>. Ready for automated CLI upload.
                  </p>
                </div>
              </div>
              <div className="hub-actions" style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                <button
                  type="button"
                  className="btn-copy-code"
                  style={{
                    background: serverSaveStatus?.saved ? 'rgba(52,211,153,0.15)' : 'rgba(56,189,248,0.15)',
                    color: serverSaveStatus?.saved ? '#34d399' : '#38bdf8',
                    borderColor: serverSaveStatus?.saved ? 'rgba(52,211,153,0.3)' : 'rgba(56,189,248,0.3)',
                  }}
                  onClick={() => void handleSavePackToDisk()}
                  disabled={isSavingToServer}
                  title="Save or re-save all generated reels and manifest.json to the server disk folder"
                >
                  {isSavingToServer
                    ? '⏳ Saving...'
                    : serverSaveStatus?.saved
                      ? '🔄 Re-save to Disk'
                      : '💾 Save to Disk'}
                </button>
                {serverSaveStatus?.folderPath && (
                  <button
                    type="button"
                    className="btn-copy-code"
                    style={{ background: 'rgba(255,255,255,0.08)', color: '#fff' }}
                    onClick={() => void handleOpenFolder(serverSaveStatus.folderPath)}
                    title="Open folder in Finder or File Manager"
                  >
                    📂 Open in Finder
                  </button>
                )}
                <button
                  type="button"
                  className="btn-copy-code"
                  style={{ background: 'rgba(255,255,255,0.06)', color: '#cbd5e1' }}
                  onClick={() => setIsHubCollapsed((prev) => !prev)}
                  title={isHubCollapsed ? 'Expand Hub details' : 'Collapse Hub details'}
                >
                  {isHubCollapsed ? '▼ Expand Hub' : '▲ Minimize'}
                </button>
              </div>
            </div>

            {/* Collapsible Hub Rows */}
            {!isHubCollapsed && (
              <>
                {/* Saving Folder Row */}
                <div className="hub-row">
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span className="hub-label">📁 Saving Folder (Server / Cloudspace):</span>
                    <span style={{ fontSize: '0.72rem', color: '#94a3b8' }}>{completedCount} MP4 videos + manifest.json</span>
                  </div>
                  <div className="hub-code-box">
                    <code>{serverSaveStatus?.folderPath || 'Saving to exports/...'}</code>
                    <button
                      type="button"
                      className="btn-copy-code"
                      onClick={() => handleCopyText(serverSaveStatus?.folderPath || '', 'folder')}
                      disabled={!serverSaveStatus?.folderPath}
                    >
                      {copiedField === 'folder' ? '✅ Copied!' : '📋 Copy Path'}
                    </button>
                  </div>
                  {serverSaveStatus?.saved && (
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginTop: '6px', fontSize: '0.74rem', color: '#34d399', fontFamily: 'monospace' }}>
                      <span>🕒 Updated: {new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })} · {new Date().toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true })}</span>
                      <span style={{ padding: '1px 6px', borderRadius: '9999px', background: 'rgba(16, 185, 129, 0.2)', border: '1px solid rgba(16, 185, 129, 0.4)', fontWeight: 'bold', fontSize: '0.68rem' }}>Just now</span>
                    </div>
                  )}
                </div>

                {/* CLI Command Row */}
                <div className="hub-row">
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span className="hub-label">💻 CLI Command for Bulk Uploader Script:</span>
                    <span style={{ fontSize: '0.72rem', color: '#38bdf8' }}>Ready to paste in terminal</span>
                  </div>
                  <div className="hub-code-box">
                    <code>
                      {serverSaveStatus?.cliCommand ||
                        buildUploaderCliCommand({
                          folderPath: serverSaveStatus?.folderPath || 'exports',
                          template: cliTemplate,
                        })}
                    </code>
                    <button
                      type="button"
                      className="btn-copy-code"
                      onClick={() =>
                        handleCopyText(
                          serverSaveStatus?.cliCommand ||
                            buildUploaderCliCommand({
                              folderPath: serverSaveStatus?.folderPath || 'exports',
                              template: cliTemplate,
                            }),
                          'cmd',
                        )
                      }
                    >
                      {copiedField === 'cmd' ? '✅ Copied!' : '📋 Copy CLI Command'}
                    </button>
                  </div>
                </div>

                {/* Quick Template Customization Accordion */}
                <div className="hub-settings-toggle">
                  <button
                    type="button"
                    className="link-btn"
                    onClick={() => setShowCliConfig((prev) => !prev)}
                  >
                    {showCliConfig ? '▼ Hide CLI Command Settings' : '⚙️ Customize CLI Command Script / Template'}
                  </button>
                  {showCliConfig && (
                    <div className="hub-settings-drawer">
                      <label>
                        <span>
                          CLI Command Template (supports <code>{'{folder}'}</code>, <code>{'{manifest}'}</code>, <code>{'{file}'}</code>):
                        </span>
                        <div style={{ display: 'flex', gap: '8px', marginTop: '6px' }}>
                          <input
                            type="text"
                            className="bulk-text-input"
                            style={{ flex: 1, padding: '6px 10px', fontSize: '0.8rem', background: '#0f172a', color: '#f8fafc', border: '1px solid #334155', borderRadius: '6px' }}
                            value={cliTemplate}
                            onChange={(e) => handleUpdateCliTemplate(e.target.value)}
                            placeholder='python scripts/bulk_uploader.py --folder "{folder}"'
                          />
                          <button
                            type="button"
                            className="btn-copy-code"
                            onClick={() => handleUpdateCliTemplate('python scripts/bulk_uploader.py --folder "{folder}"')}
                            title="Reset to default uploader script template"
                          >
                            Reset Default
                          </button>
                        </div>
                      </label>
                    </div>
                  )}
                </div>
              </>
            )}
          </div>
        )}

        {/* Modal Footer Controls */}
        <div className="bulk-modal-footer">
          <div className="footer-left">
            {completedCount > 0 && (
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className="btn btn-zip-download"
                  onClick={handleDownloadZip}
                  disabled={zipProgress !== null || zipDownloaded}
                  title={zipDownloaded ? 'Already downloaded — generate a new batch to re-download' : undefined}
                >
                  {zipProgress !== null ? (
                    <>
                      <span className="spinner" /> Packaging ZIP ({zipProgress}%)…
                    </>
                  ) : zipDownloaded ? (
                    <>✅ ZIP Pack Downloaded ({completedCount} Reels)</>
                  ) : (
                    <>
                      📦 Download ZIP Pack ({completedCount} Reels · manifest.json)
                    </>
                  )}
                </button>
                <label style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                  <span>Manifest:</span>
                  <select
                    className="bulk-select"
                    style={{ fontSize: '0.78rem', padding: '4px 8px', height: '34px', width: 'auto', borderRadius: '6px' }}
                    value={manifestFormat}
                    onChange={(e) => setManifestFormat(e.target.value as ManifestFormat)}
                    title="Choose manifest.json structure inside the ZIP archive"
                  >
                    <option value="array">Array [ ] (Format 1 Recommended)</option>
                    <option value="keyValue">Key-Value Dictionary &#123; &#125;</option>
                  </select>
                </label>
                {onOpenPublisher && (
                  <button
                    type="button"
                    className="btn btn-publisher-open"
                    onClick={() => {
                      const activePack = lastPackFolderName || (serverSaveStatus?.folderPath ? serverSaveStatus.folderPath.split('/').pop() : '') || ''
                      if (studio?.setSelectedReelIds) {
                        const batchReelIds = activePack ? studio.reels.filter((r) => r.batchName === activePack).map((r) => r.id) : []
                        if (batchReelIds.length > 0) {
                          studio.setSelectedReelIds(batchReelIds)
                        } else {
                          const completedCount = Object.values(batchStatuses).filter((s) => s.status === 'completed').length
                          if (completedCount > 0 && activePack) {
                            studio.setSelectedReelIds(Array.from({ length: completedCount }, (_, idx) => `bulk-${activePack}-${idx}`))
                          }
                        }
                      }
                      onClose()
                      onOpenPublisher(serverSaveStatus?.folderPath)
                    }}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '6px',
                      background: 'linear-gradient(135deg, #10b981 0%, #059669 100%)',
                      color: '#ffffff',
                      border: '1px solid #34d399',
                      fontWeight: 700,
                      fontSize: '0.82rem',
                      padding: '0.45rem 0.95rem',
                      borderRadius: '8px',
                      boxShadow: '0 0 14px rgba(16, 185, 129, 0.4)',
                      cursor: 'pointer',
                    }}
                    title="Open newly generated batch in Bulk Publisher Studio to pre-schedule drops"
                  >
                    <span>🚀</span>
                    <span>Manage &amp; Schedule in Bulk Publisher</span>
                  </button>
                )}
              </div>
            )}
          </div>

          <div className="footer-right">
            {isProcessing ? (
              <button
                type="button"
                className="btn btn-danger"
                onClick={handleCancelBatch}
              >
                ⏹ Stop Batch
              </button>
            ) : batchDone ? (
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <button
                  type="button"
                  className="btn btn-bulk-publisher"
                  onClick={() => {
                    const activePack = lastPackFolderName || (serverSaveStatus?.folderPath ? serverSaveStatus.folderPath.split('/').pop() : '') || ''
                    if (studio?.setSelectedReelIds) {
                      const batchReelIds = activePack ? studio.reels.filter((r) => r.batchName === activePack).map((r) => r.id) : []
                      if (batchReelIds.length > 0) {
                        studio.setSelectedReelIds(batchReelIds)
                      } else {
                        const completedCount = Object.values(batchStatuses).filter((s) => s.status === 'completed').length
                        if (completedCount > 0 && activePack) {
                          studio.setSelectedReelIds(Array.from({ length: completedCount }, (_, idx) => `bulk-${activePack}-${idx}`))
                        }
                      }
                    }
                    if (onOpenPublisher) {
                      onOpenPublisher(activePack)
                    } else if (studio?.setActiveTab) {
                      studio.setActiveTab('schedule')
                    }
                  }}
                  title="Open Publisher Queue with newly generated reels ready to schedule & publish"
                  style={{
                    background: 'linear-gradient(135deg, #10B981, #059669)',
                    color: '#fff',
                    fontWeight: 700,
                    boxShadow: '0 0 16px rgba(16,185,129,0.4)',
                    padding: '8px 18px',
                    borderRadius: '8px',
                    cursor: 'pointer',
                  }}
                >
                  🚀 Go to Publishing Queue ({completedCount} Reels Ready)
                </button>
                <button
                  type="button"
                  className="btn btn-bulk-primary"
                  onClick={() => setBatchDone(false)}
                  title="Generate another batch"
                  style={{ opacity: 0.8 }}
                >
                  🔄 New Batch
                </button>
              </div>
            ) : (
              <button
                type="button"
                className="btn btn-bulk-primary"
                onClick={handleStartBatch}
                disabled={selectedCount === 0}
              >
                🚀 Generate {selectedCount} Reels ({formatTotalBatchEstimate(totalEstimatedSeconds)})
              </button>
            )}
          </div>
        </div>

        {/* Video Preview Modal (When clicking Play on a generated reel) */}
        {previewVideoUrl && (
          <div className="video-preview-modal-overlay" onClick={() => setPreviewVideoUrl(null)}>
            <div className="video-preview-box" onClick={(e) => e.stopPropagation()}>
              <video
                src={previewVideoUrl}
                controls
                autoPlay
                className="batch-preview-video"
              />
              <button
                type="button"
                className="btn primary btn-close-preview"
                onClick={() => setPreviewVideoUrl(null)}
              >
                Close Preview
              </button>
            </div>
          </div>
        )}

        {/* Toast Notification Banner */}
        {toastMessage && (
          <div className="bulk-toast-banner">
            <span>{toastMessage}</span>
          </div>
        )}
      </div>
    </div>
  )
}
