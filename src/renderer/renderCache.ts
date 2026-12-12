type CanvasSurface = OffscreenCanvas | HTMLCanvasElement

const MAX_STATIC_LAYERS = 16
const staticLayerCache = new Map<string, CanvasSurface>()

function createOffscreenSurface(width: number, height: number): CanvasSurface | null {
  if (width <= 0 || height <= 0) return null
  if (typeof OffscreenCanvas !== 'undefined') {
    return new OffscreenCanvas(width, height)
  }
  if (typeof document !== 'undefined' && typeof document.createElement === 'function') {
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    return canvas
  }
  return null
}

/**
 * Draw and cache a static visual layer (e.g. Islamic border, parchment paper + frame)
 * onto an offscreen canvas so subsequent animation/export frames can blit it with a single drawImage().
 * Returns true if the layer was cached and drawn via drawImage, or false if offscreen canvases
 * are unavailable in the current environment (e.g. Node unit tests).
 */
export function drawCachedStaticLayer(
  ctx: CanvasRenderingContext2D,
  key: string,
  width: number,
  height: number,
  draw: (layerCtx: CanvasRenderingContext2D) => void,
): boolean {
  let cached = staticLayerCache.get(key)
  if (cached) {
    // Refresh LRU order
    staticLayerCache.delete(key)
    staticLayerCache.set(key, cached)
    ctx.drawImage(cached as unknown as CanvasImageSource, 0, 0)
    return true
  }

  const surface = createOffscreenSurface(width, height)
  if (!surface) return false

  const layerCtx = surface.getContext('2d') as unknown as CanvasRenderingContext2D | null
  if (!layerCtx) return false

  draw(layerCtx)

  if (staticLayerCache.size >= MAX_STATIC_LAYERS) {
    const oldestKey = staticLayerCache.keys().next().value
    if (oldestKey !== undefined) {
      staticLayerCache.delete(oldestKey)
    }
  }
  staticLayerCache.set(key, surface)
  ctx.drawImage(surface as unknown as CanvasImageSource, 0, 0)
  return true
}

export function clearStaticLayerCache(): void {
  staticLayerCache.clear()
}

export function getStaticLayerCacheSize(): number {
  return staticLayerCache.size
}
