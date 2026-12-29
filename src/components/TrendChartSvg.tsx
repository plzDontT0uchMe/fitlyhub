interface TrendPoint {
  date: string
  value: number
}

interface TrendChartSvgProps {
  points: TrendPoint[]
  targetValue: number | null
  unit: string
  label: string
}

function shortDate(iso: string): string {
  const parts = iso.split("-")
  if (parts.length !== 3) return iso
  return `${parts[2]}.${parts[1]}`
}

export function TrendChartSvg(props: TrendChartSvgProps) {
  if (props.points.length === 0) {
    return (
      <div className="chart-empty">
        Добавьте замеры, чтобы увидеть график динамики.
      </div>
    )
  }

  const width = 360
  const height = 164
  const padL = 36
  const padR = 16
  const padT = 20
  const padB = 28
  const plotW = width - padL - padR
  const plotH = height - padT - padB

  const allValues = [
    ...props.points.map((p) => p.value),
    ...(props.targetValue !== null ? [props.targetValue] : []),
  ]
  const rawMin = Math.min(...allValues)
  const rawMax = Math.max(...allValues)
  const spread = Math.max(2, rawMax - rawMin)
  const yMin = rawMin - spread * 0.16
  const yMax = rawMax + spread * 0.18

  const xFor = (idx: number): number => {
    if (props.points.length === 1) return padL + plotW / 2
    return padL + (idx / (props.points.length - 1)) * plotW
  }

  const yFor = (val: number): number => {
    return padT + ((yMax - val) / (yMax - yMin)) * plotH
  }

  const coords = props.points.map((p, idx) => ({
    x: xFor(idx),
    y: yFor(p.value),
    date: p.date,
    value: p.value,
  }))

  const linePath = coords
    .map((c, idx) => `${idx === 0 ? "M" : "L"} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`)
    .join(" ")

  const areaPath =
    coords.length > 1
      ? `${linePath} L ${coords[coords.length - 1].x.toFixed(1)} ${(padT + plotH).toFixed(1)} L ${coords[0].x.toFixed(1)} ${(padT + plotH).toFixed(1)} Z`
      : ""

  const yTicks = [yMax, (yMax + yMin) / 2, yMin]
  const targetY = props.targetValue !== null ? yFor(props.targetValue) : null

  return (
    <div className="trend-chart-box">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="trend-svg"
        role="img"
        aria-label={`График: ${props.label}`}
      >
        <defs>
          <linearGradient id="trendGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--accent)" stopOpacity="0.28" />
            <stop offset="100%" stopColor="var(--accent)" stopOpacity="0.02" />
          </linearGradient>
        </defs>

        {/* Horizontal grid lines */}
        {yTicks.map((tick, idx) => {
          const y = yFor(tick)
          return (
            <g key={idx}>
              <line
                x1={padL}
                y1={y}
                x2={width - padR}
                y2={y}
                stroke="var(--border)"
                strokeWidth="1"
              />
              <text
                x={padL - 6}
                y={y + 3.5}
                textAnchor="end"
                fontSize="9.5"
                fill="var(--text-muted)"
              >
                {tick.toFixed(1)}
              </text>
            </g>
          )
        })}

        {/* Target dashed line */}
        {targetY !== null && props.targetValue !== null && (
          <g>
            <line
              x1={padL}
              y1={targetY}
              x2={width - padR}
              y2={targetY}
              stroke="var(--teal)"
              strokeWidth="1.4"
              strokeDasharray="4 4"
            />
            <text
              x={width - padR}
              y={Math.max(12, targetY - 4)}
              textAnchor="end"
              fontSize="9.5"
              fontWeight="700"
              fill="var(--teal)"
            >
              Цель: {props.targetValue} {props.unit}
            </text>
          </g>
        )}

        {/* Area & Line */}
        {areaPath && <path d={areaPath} fill="url(#trendGrad)" />}
        {coords.length > 1 && (
          <path
            d={linePath}
            fill="none"
            stroke="var(--accent)"
            strokeWidth="2.4"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        )}

        {/* Points & labels */}
        {coords.map((pt, idx) => {
          const showLabel =
            coords.length <= 6 ||
            idx === 0 ||
            idx === coords.length - 1 ||
            idx === Math.floor(coords.length / 2)
          return (
            <g key={`${pt.date}-${idx}`}>
              <circle
                cx={pt.x}
                cy={pt.y}
                r="4"
                fill="var(--surface)"
                stroke="var(--accent)"
                strokeWidth="2.2"
              />
              {showLabel && (
                <>
                  <text
                    x={pt.x}
                    y={Math.max(12, pt.y - 8)}
                    textAnchor="middle"
                    fontSize="9.5"
                    fontWeight="700"
                    fill="var(--text)"
                  >
                    {pt.value}
                  </text>
                  <text
                    x={pt.x}
                    y={height - 8}
                    textAnchor="middle"
                    fontSize="9"
                    fill="var(--text-muted)"
                  >
                    {shortDate(pt.date)}
                  </text>
                </>
              )}
            </g>
          )
        })}
      </svg>
    </div>
  )
}
