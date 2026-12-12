import type { BorderType, ReelConfig } from '../types'
import { getAllAvailableWallpapers, type CuratedMedia, type StockCategory } from '../api/unsplash'

type MotionType = ReelConfig['motion']['type']

const STORAGE_KEY = 'islamic-reels:creative-moves:v1'
const MAX_STORED_MOVES = 24
let memoryFallback: CreativeMove[] = []

function hasLocalStorage(): boolean {
  try {
    return typeof localStorage !== 'undefined' && typeof localStorage.getItem === 'function'
  } catch {
    return false
  }
}

export interface CreativeMove {
  backgroundId?: string
  category?: StockCategory | string
  motionType: MotionType
  layoutMode?: NonNullable<ReelConfig['text']['layoutMode']>
  borderType?: BorderType
  timestamp: number
}

const CINEMATIC_MOTIONS: MotionType[] = [
  'kenburns-zoom',
  'kenburns-zoom-out',
  'kenburns-pan',
  'kenburns-drift-up',
  'kenburns-drift-diagonal',
  'kenburns-pulse',
]

/**
 * Load recent creative moves from localStorage safely.
 */
export function getRecentCreativeMoves(limit = MAX_STORED_MOVES): CreativeMove[] {
  try {
    if (!hasLocalStorage()) return memoryFallback.slice(-limit)
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    return parsed.slice(-limit)
  } catch {
    return memoryFallback.slice(-limit)
  }
}

/**
 * Persist a creative move so subsequent random/bulk selections avoid repeating recent choices.
 */
export function recordCreativeMove(move: Omit<CreativeMove, 'timestamp'>): CreativeMove {
  const entry: CreativeMove = { ...move, timestamp: Date.now() }
  try {
    if (!hasLocalStorage()) {
      memoryFallback = [...memoryFallback, entry].slice(-MAX_STORED_MOVES)
      return entry
    }
    const existing = getRecentCreativeMoves(MAX_STORED_MOVES - 1)
    const next = [...existing, entry].slice(-MAX_STORED_MOVES)
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next))
  } catch {
    memoryFallback = [...memoryFallback, entry].slice(-MAX_STORED_MOVES)
  }
  return entry
}

/**
 * Clear stored creative move history.
 */
export function clearCreativeMoves(): void {
  memoryFallback = []
  try {
    if (hasLocalStorage()) {
      localStorage.removeItem(STORAGE_KEY)
    }
  } catch {
    // Ignore
  }
}

/**
 * Pick an item from `candidates` that is not in `recentKeys` (ordered oldest -> newest).
 * If all candidates were used recently, falls back to the least-recently-used candidate
 * so consecutive picks never repeat the most recent choice.
 */
export function pickNonRepeating<T>(
  candidates: readonly T[],
  recentKeys: readonly string[],
  getKey: (item: T) => string,
  rng: () => number = Math.random,
): T {
  if (candidates.length === 0) {
    throw new Error('pickNonRepeating requires at least one candidate')
  }
  if (candidates.length === 1) {
    return candidates[0]
  }

  const recentSet = new Set(recentKeys)
  const fresh = candidates.filter((c) => !recentSet.has(getKey(c)))
  if (fresh.length > 0) {
    return fresh[Math.floor(rng() * fresh.length)]
  }

  // All candidates appeared in recentKeys: pick the one whose last occurrence is oldest
  let oldestIdx = Number.POSITIVE_INFINITY
  let oldestCandidate = candidates[0]
  for (const candidate of candidates) {
    const key = getKey(candidate)
    const lastIdx = recentKeys.lastIndexOf(key)
    if (lastIdx < oldestIdx) {
      oldestIdx = lastIdx
      oldestCandidate = candidate
    }
  }
  return oldestCandidate
}

export interface DiscoverySelection {
  background: CuratedMedia
  motionType: MotionType
}

/**
 * Antialgorithm-style discovery: picks a background (preferring an unseen category and URL)
 * and a cinematic motion that hasn't been used in recent moves, then records the move.
 */
export function pickAntiAlgorithmDiscovery(rng: () => number = Math.random): DiscoverySelection {
  const recent = getRecentCreativeMoves()
  const recentCategories = recent.slice(-4).map((m) => m.category).filter(Boolean) as string[]
  const recentBgIds = recent.slice(-12).map((m) => m.backgroundId).filter(Boolean) as string[]
  const recentMotions = recent.slice(-3).map((m) => m.motionType)

  const allWallpapers = getAllAvailableWallpapers()
  const freshCategoryPool = allWallpapers.filter((w) => !recentCategories.includes(w.category))
  const bgPool = freshCategoryPool.length > 0 ? freshCategoryPool : allWallpapers

  const background = pickNonRepeating(bgPool, recentBgIds, (w) => w.id, rng)
  const motionType = pickNonRepeating(CINEMATIC_MOTIONS, recentMotions, (m) => m, rng)

  recordCreativeMove({
    backgroundId: background.id,
    category: background.category,
    motionType,
  })

  return { background, motionType }
}
