import type { LucideIcon } from 'lucide-react'
import { Ban, Sparkles, Frame, Crown, Film } from 'lucide-react'
import type { BorderType } from '../types'

interface BorderPanelProps {
  borderType: BorderType
  color: string
  opacity: number
  onBorderType: (type: BorderType) => void
  onColor: (color: string) => void
  onOpacity: (opacity: number) => void
}

const BORDER_OPTIONS: Array<{ id: BorderType; label: string; Icon: LucideIcon; desc: string }> = [
  { id: 'none', label: 'None', Icon: Ban, desc: 'No decorative frame' },
  { id: 'gilded-corners', label: 'Gilded Corners', Icon: Sparkles, desc: 'Arabesque Ottoman floral filigree' },
  { id: 'islamic-geometric', label: 'Geometric Frame', Icon: Frame, desc: 'Andalusian double gold line & stars' },
  { id: 'royal-arch', label: 'Royal Arch', Icon: Crown, desc: 'Moorish horseshoe arch centerpiece' },
  { id: 'vignette-feather', label: 'Vignette', Icon: Film, desc: 'Cinematic edge focus shadow' },
]

const QUICK_COLORS = [
  { label: 'Gold', hex: '#ffd700' },
  { label: 'Warm Amber', hex: '#f59e0b' },
  { label: 'Royal Cyan', hex: '#80deea' },
  { label: 'Pure White', hex: '#ffffff' },
  { label: 'Emerald', hex: '#10b981' },
  { label: 'Rose Gold', hex: '#f43f5e' },
]

export function BorderPanel({
  borderType,
  color,
  opacity,
  onBorderType,
  onColor,
  onOpacity,
}: BorderPanelProps) {
  return (
    <section className="panel" id="border-panel">
      <h2>Islamic Borders & Arabesque Frames</h2>

      <div className="motion-grid" style={{ marginBottom: '0.8rem' }}>
        {BORDER_OPTIONS.map(({ id, label, Icon, desc }) => (
          <button
            key={id}
            type="button"
            className={`motion-card ${borderType === id ? 'active' : ''}`}
            onClick={() => onBorderType(id)}
            title={desc}
          >
            <span className="motion-icon">
              <Icon className="w-4 h-4" aria-hidden="true" />
            </span>
            <div className="motion-info">
              <span className="motion-title">{label}</span>
              <span className="motion-desc">{desc}</span>
            </div>
          </button>
        ))}
      </div>

      {borderType !== 'none' && (
        <>
          <div className="row" style={{ marginTop: '0.4rem' }}>
            <label style={{ flex: 1 }}>
              Frame Color
              <div style={{ display: 'flex', gap: '0.4rem', alignItems: 'center', marginTop: '0.2rem' }}>
                <input
                  type="color"
                  value={color}
                  onChange={(e) => onColor(e.target.value)}
                  style={{ width: '38px', height: '32px', padding: '0.1rem', cursor: 'pointer' }}
                />
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.25rem' }}>
                  {QUICK_COLORS.map((c) => (
                    <button
                      key={c.hex}
                      type="button"
                      className="chip"
                      style={{
                        padding: '0.2rem 0.45rem',
                        fontSize: '0.74rem',
                        borderColor: color.toLowerCase() === c.hex.toLowerCase() ? '#ffd700' : 'transparent',
                      }}
                      onClick={() => onColor(c.hex)}
                    >
                      {c.label}
                    </button>
                  ))}
                </div>
              </div>
            </label>
          </div>

          <div className="row" style={{ marginTop: '0.4rem' }}>
            <label style={{ flex: 1 }}>
              Frame Opacity ({Math.round(opacity * 100)}%)
              <input
                type="range"
                min={0.1}
                max={1.0}
                step={0.05}
                value={opacity}
                onChange={(e) => onOpacity(Number(e.target.value))}
                style={{ marginTop: '0.2rem' }}
              />
            </label>
          </div>
        </>
      )}
    </section>
  )
}
