import { memo } from 'react'

// Cross sections of a torus, a twisted loop and a trefoil. Project the
// sections into screen space and paint in depth order for hidden lines.
const tau = Math.PI * 2
type Point = [number, number, number]
type Shape = 'Starter' | 'Pro' | 'Team'

function curve(shape: Shape, t: number): Point {
  const { cos, sin } = Math
  if (shape === 'Starter') return [41 * cos(t), 24 * sin(t), 34 * sin(t)]
  if (shape === 'Pro') {
    const r = 38 + 8 * cos(3 * t)
    return [r * cos(t), r * sin(t) * .84, 22 * sin(3 * t)]
  }
  return [
    15 * (sin(t) + 2 * sin(2 * t)),
    13 * (cos(t) - 2 * cos(2 * t)),
    20 * sin(3 * t),
  ]
}

function section(shape: Shape, t: number) {
  const [x, y, z] = curve(shape, t)
  const [u, v, w] = curve(shape, t + .001)
  const dx = u - x, dy = v - y, dz = w - z
  const tilt = Math.atan2(dy, dx) * 180 / Math.PI
  const radius = shape === 'Pro' ? 20 + 3 * Math.sin(3 * t) : shape === 'Team' ? 12 : 15
  const width = radius * Math.abs(dz) / Math.hypot(dx, dy, dz)
  return { x, y, z, radius, width, tilt }
}

const colors = {
  Starter: ['#dce8ff', '#8196c6', '#43537c', '#121826'],
  Pro: ['#f4eaff', '#b799ff', '#8050ed', '#29164c'],
  Team: ['#d6fff5', '#67d7cf', '#337176', '#0d222a'],
}

export const Artwork = memo(function Artwork({ shape }: { shape: Shape }) {
  const paint = colors[shape]
  const count = shape === 'Team' ? 154 : 102
  const rings = Array.from({ length: count }, (_, i) => section(shape, i * tau / count))
  rings.sort((a, b) => a.z - b.z)
  return (
    <svg className="artwork" viewBox="-72 -72 144 144" fill="none" aria-hidden="true">
      <defs>
        <linearGradient id={shape} x1="5%" x2="95%" y1="100%" y2="0%">
          <stop stopColor={paint[2]} />
          <stop offset=".4" stopColor={paint[1]} />
          <stop offset=".68" stopColor={paint[0]} />
          <stop offset="1" stopColor={paint[2]} />
        </linearGradient>
      </defs>
      <g transform={shape === 'Starter' ? 'rotate(-36)' : 'rotate(-20)'}>
        {rings.map(({ x, y, z, width, radius, tilt }, i) => (
          <ellipse key={i} rx={width} ry={radius}
            transform={`translate(${x} ${y}) rotate(${tilt})`}
            stroke={`url(#${shape})`} strokeOpacity={.77 + z / 130} strokeWidth=".9"
            fill={paint[3]} fillOpacity=".19" />
        ))}
      </g>
    </svg>
  )
})

export function Orbit() {
  return (
    <svg className="sky" viewBox="0 0 1440 600" preserveAspectRatio="xMidYMin slice" aria-hidden="true">
      <defs>
        <linearGradient id="light">
          <stop stopColor="#9278fc" stopOpacity="0" />
          <stop offset=".22" stopColor="#bda3ff" stopOpacity=".58" />
          <stop offset=".48" stopColor="#8479ed" stopOpacity=".12" />
          <stop offset=".8" stopColor="#917bdf" stopOpacity=".48" />
          <stop offset="1" stopColor="#c6a9ff" stopOpacity="0" />
        </linearGradient>
      </defs>
      <g fill="none" stroke="url(#light)" strokeWidth=".85">
        <ellipse cx="720" cy="568" rx="916" ry="438" transform="rotate(-9 720 568)" />
        <ellipse cx="720" cy="583" rx="940" ry="429" transform="rotate(8 720 583)" opacity=".6" />
      </g>
      {[[170, 117], [306, 226], [1218, 161], [1057, 80], [91, 301], [1350, 252]].map(([x, y], i) => (
        <g key={i} transform={`translate(${x} ${y}) scale(${i % 3 === 0 ? 1 : .6})`}>
          <path fill="#ded6ff" d="M0-7Q.6-.6 7 0Q.6.6 0 7Q-.6.6-7 0Q-.6-.6 0-7" />
        </g>
      ))}
      {Array.from({ length: 76 }, (_, i) => (
        <circle key={i} fill="#e4dcff" cx={i * 353 % 1440} cy={i * 187 % 400}
          r={i % 3 === 0 ? 1 : .75} opacity={.12 + i % 5 * .09} />
      ))}
    </svg>
  )
}
