interface RadarAxis {
  label: string
  score: number
  color: string
}

interface ResumeRadarChartProps {
  axes: RadarAxis[]
}

export function ResumeRadarChart({ axes }: ResumeRadarChartProps) {
  const size = 260
  const cx = size / 2
  const cy = size / 2
  const maxRadius = 86
  const levels = [0.25, 0.5, 0.75, 1]

  const getPoint = (index: number, ratio: number) => {
    const angle = (-Math.PI / 2) + (index * 2 * Math.PI) / axes.length
    return {
      x: cx + Math.cos(angle) * maxRadius * ratio,
      y: cy + Math.sin(angle) * maxRadius * ratio,
    }
  }

  const polygonPoints = (ratio: number) =>
    axes
      .map((_, index) => {
        const pt = getPoint(index, ratio)
        return `${pt.x.toFixed(1)},${pt.y.toFixed(1)}`
      })
      .join(' ')

  const dataPoints = axes.map((axis, index) =>
    getPoint(index, Math.max(0.08, Math.min(1, axis.score / 100))),
  )
  const dataPolygon = dataPoints
    .map((pt) => `${pt.x.toFixed(1)},${pt.y.toFixed(1)}`)
    .join(' ')

  return (
    <svg
      className="rc-radar-svg"
      viewBox={`0 0 ${size} ${size}`}
      role="img"
      aria-label="Grafik radar skor resume 5 kategori"
    >
      {levels.map((level) => (
        <polygon
          key={level}
          points={polygonPoints(level)}
          fill="none"
          stroke="#d6e2db"
          strokeWidth="1"
        />
      ))}

      {axes.map((_, index) => {
        const outer = getPoint(index, 1)
        return (
          <line
            key={`spoke-${index}`}
            x1={cx}
            y1={cy}
            x2={outer.x}
            y2={outer.y}
            stroke="#e2ebe5"
            strokeWidth="1"
          />
        )
      })}

      <polygon
        points={dataPolygon}
        fill="rgba(23, 89, 74, 0.14)"
        stroke="#17594a"
        strokeWidth="2"
      />

      {dataPoints.map((pt, index) => (
        <circle
          key={`pt-${axes[index].label}`}
          cx={pt.x}
          cy={pt.y}
          r="3.5"
          fill={axes[index].color}
        />
      ))}

      {axes.map((axis, index) => {
        const labelPos = getPoint(index, 1.24)
        return (
          <g key={`lbl-${axis.label}`}>
            <text
              x={labelPos.x}
              y={labelPos.y}
              textAnchor="middle"
              dominantBaseline="middle"
              className="rc-radar-label"
            >
              {axis.label}
            </text>
          </g>
        )
      })}
    </svg>
  )
}
