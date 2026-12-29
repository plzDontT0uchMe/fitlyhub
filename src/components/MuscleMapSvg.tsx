import { MUSCLE_LABELS_RU } from "../data/exercise-media"
import type { MuscleKey } from "../types/models"

interface MuscleMapSvgProps {
  primaryMuscles: MuscleKey[]
  secondaryMuscles: MuscleKey[]
}

export function MuscleMapSvg(props: MuscleMapSvgProps) {
  const primarySet = new Set(props.primaryMuscles)
  const secondarySet = new Set(props.secondaryMuscles)

  const fillFor = (muscle: MuscleKey): string => {
    if (primarySet.has(muscle)) return "var(--accent)"
    if (secondarySet.has(muscle)) return "var(--teal)"
    return "var(--surface-3)"
  }

  const opacityFor = (muscle: MuscleKey): number => {
    if (primarySet.has(muscle)) return 0.94
    if (secondarySet.has(muscle)) return 0.72
    return 0.55
  }

  return (
    <div className="muscle-map-wrap">
      <div className="muscle-map-grid">
        {/* FRONT VIEW */}
        <div className="muscle-figure">
          <div className="muscle-figure-label">Спереди</div>
          <svg
            viewBox="0 0 180 270"
            className="muscle-svg"
            role="img"
            aria-label="Анатомия мышц спереди"
          >
            {/* Head & base silhouette */}
            <circle cx="90" cy="24" r="14" fill="var(--surface-3)" opacity="0.65" />
            {/* Neck */}
            <rect
              x="82"
              y="37"
              width="16"
              height="12"
              rx="4"
              fill={fillFor("neck")}
              opacity={opacityFor("neck")}
            />
            {/* Traps front collar */}
            <path
              d="M66 49 Q90 42 114 49 L106 57 L74 57 Z"
              fill={fillFor("traps")}
              opacity={opacityFor("traps")}
            />
            {/* Shoulders (front delts) */}
            <ellipse
              cx="53"
              cy="63"
              rx="12"
              ry="13"
              fill={fillFor("shoulders")}
              opacity={opacityFor("shoulders")}
            />
            <ellipse
              cx="127"
              cy="63"
              rx="12"
              ry="13"
              fill={fillFor("shoulders")}
              opacity={opacityFor("shoulders")}
            />
            {/* Chest */}
            <path
              d="M63 57 Q77 54 88 61 L88 83 Q72 86 62 76 Z"
              fill={fillFor("chest")}
              opacity={opacityFor("chest")}
            />
            <path
              d="M117 57 Q103 54 92 61 L92 83 Q108 86 118 76 Z"
              fill={fillFor("chest")}
              opacity={opacityFor("chest")}
            />
            {/* Lats visible from front sides */}
            <path
              d="M61 78 L67 84 L66 106 L58 97 Z"
              fill={fillFor("lats")}
              opacity={opacityFor("lats")}
            />
            <path
              d="M119 78 L113 84 L114 106 L122 97 Z"
              fill={fillFor("lats")}
              opacity={opacityFor("lats")}
            />
            {/* Abdominals */}
            <rect
              x="71"
              y="86"
              width="38"
              height="48"
              rx="10"
              fill={fillFor("abdominals")}
              opacity={opacityFor("abdominals")}
            />
            <line x1="90" y1="88" x2="90" y2="132" stroke="var(--surface)" strokeWidth="1.5" opacity="0.6" />
            <line x1="73" y1="101" x2="107" y2="101" stroke="var(--surface)" strokeWidth="1.5" opacity="0.6" />
            <line x1="73" y1="116" x2="107" y2="116" stroke="var(--surface)" strokeWidth="1.5" opacity="0.6" />
            {/* Biceps */}
            <ellipse
              cx="45"
              cy="91"
              rx="8.5"
              ry="17"
              transform="rotate(8 45 91)"
              fill={fillFor("biceps")}
              opacity={opacityFor("biceps")}
            />
            <ellipse
              cx="135"
              cy="91"
              rx="8.5"
              ry="17"
              transform="rotate(-8 135 91)"
              fill={fillFor("biceps")}
              opacity={opacityFor("biceps")}
            />
            {/* Forearms */}
            <ellipse
              cx="38"
              cy="127"
              rx="6.5"
              ry="18"
              transform="rotate(10 38 127)"
              fill={fillFor("forearms")}
              opacity={opacityFor("forearms")}
            />
            <ellipse
              cx="142"
              cy="127"
              rx="6.5"
              ry="18"
              transform="rotate(-10 142 127)"
              fill={fillFor("forearms")}
              opacity={opacityFor("forearms")}
            />
            {/* Abductors (outer hip) */}
            <ellipse
              cx="63"
              cy="148"
              rx="6.5"
              ry="13"
              fill={fillFor("abductors")}
              opacity={opacityFor("abductors")}
            />
            <ellipse
              cx="117"
              cy="148"
              rx="6.5"
              ry="13"
              fill={fillFor("abductors")}
              opacity={opacityFor("abductors")}
            />
            {/* Adductors (inner thigh) */}
            <path
              d="M84 141 L89 144 L86 184 L79 178 Z"
              fill={fillFor("adductors")}
              opacity={opacityFor("adductors")}
            />
            <path
              d="M96 141 L91 144 L94 184 L101 178 Z"
              fill={fillFor("adductors")}
              opacity={opacityFor("adductors")}
            />
            {/* Quadriceps */}
            <ellipse
              cx="73"
              cy="170"
              rx="12"
              ry="29"
              transform="rotate(4 73 170)"
              fill={fillFor("quadriceps")}
              opacity={opacityFor("quadriceps")}
            />
            <ellipse
              cx="107"
              cy="170"
              rx="12"
              ry="29"
              transform="rotate(-4 107 170)"
              fill={fillFor("quadriceps")}
              opacity={opacityFor("quadriceps")}
            />
            {/* Calves (front lower leg) */}
            <ellipse
              cx="71"
              cy="226"
              rx="8"
              ry="24"
              fill={fillFor("calves")}
              opacity={opacityFor("calves")}
            />
            <ellipse
              cx="109"
              cy="226"
              rx="8"
              ry="24"
              fill={fillFor("calves")}
              opacity={opacityFor("calves")}
            />
            {/* Feet */}
            <ellipse cx="69" cy="256" rx="8" ry="4.5" fill="var(--surface-3)" opacity="0.55" />
            <ellipse cx="111" cy="256" rx="8" ry="4.5" fill="var(--surface-3)" opacity="0.55" />
          </svg>
        </div>

        {/* BACK VIEW */}
        <div className="muscle-figure">
          <div className="muscle-figure-label">Сзади</div>
          <svg
            viewBox="0 0 180 270"
            className="muscle-svg"
            role="img"
            aria-label="Анатомия мышц сзади"
          >
            {/* Head */}
            <circle cx="90" cy="24" r="14" fill="var(--surface-3)" opacity="0.65" />
            {/* Neck */}
            <rect
              x="82"
              y="37"
              width="16"
              height="11"
              rx="4"
              fill={fillFor("neck")}
              opacity={opacityFor("neck")}
            />
            {/* Traps */}
            <path
              d="M68 50 L90 44 L112 50 L102 74 L90 80 L78 74 Z"
              fill={fillFor("traps")}
              opacity={opacityFor("traps")}
            />
            {/* Rear Shoulders */}
            <ellipse
              cx="53"
              cy="63"
              rx="12"
              ry="13"
              fill={fillFor("shoulders")}
              opacity={opacityFor("shoulders")}
            />
            <ellipse
              cx="127"
              cy="63"
              rx="12"
              ry="13"
              fill={fillFor("shoulders")}
              opacity={opacityFor("shoulders")}
            />
            {/* Middle Back */}
            <rect
              x="76"
              y="68"
              width="28"
              height="34"
              rx="8"
              fill={fillFor("middle back")}
              opacity={opacityFor("middle back")}
            />
            {/* Lats */}
            <path
              d="M60 72 L75 76 L75 108 L64 102 Z"
              fill={fillFor("lats")}
              opacity={opacityFor("lats")}
            />
            <path
              d="M120 72 L105 76 L105 108 L116 102 Z"
              fill={fillFor("lats")}
              opacity={opacityFor("lats")}
            />
            {/* Lower Back */}
            <rect
              x="74"
              y="104"
              width="32"
              height="24"
              rx="7"
              fill={fillFor("lower back")}
              opacity={opacityFor("lower back")}
            />
            {/* Triceps */}
            <ellipse
              cx="45"
              cy="91"
              rx="9"
              ry="17"
              transform="rotate(8 45 91)"
              fill={fillFor("triceps")}
              opacity={opacityFor("triceps")}
            />
            <ellipse
              cx="135"
              cy="91"
              rx="9"
              ry="17"
              transform="rotate(-8 135 91)"
              fill={fillFor("triceps")}
              opacity={opacityFor("triceps")}
            />
            {/* Forearms */}
            <ellipse
              cx="38"
              cy="127"
              rx="6.5"
              ry="18"
              transform="rotate(10 38 127)"
              fill={fillFor("forearms")}
              opacity={opacityFor("forearms")}
            />
            <ellipse
              cx="142"
              cy="127"
              rx="6.5"
              ry="18"
              transform="rotate(-10 142 127)"
              fill={fillFor("forearms")}
              opacity={opacityFor("forearms")}
            />
            {/* Glutes */}
            <ellipse
              cx="76"
              cy="144"
              rx="15"
              ry="16"
              fill={fillFor("glutes")}
              opacity={opacityFor("glutes")}
            />
            <ellipse
              cx="104"
              cy="144"
              rx="15"
              ry="16"
              fill={fillFor("glutes")}
              opacity={opacityFor("glutes")}
            />
            {/* Abductors outer glute */}
            <ellipse
              cx="61"
              cy="145"
              rx="5"
              ry="10"
              fill={fillFor("abductors")}
              opacity={opacityFor("abductors")}
            />
            <ellipse
              cx="119"
              cy="145"
              rx="5"
              ry="10"
              fill={fillFor("abductors")}
              opacity={opacityFor("abductors")}
            />
            {/* Hamstrings */}
            <ellipse
              cx="74"
              cy="179"
              rx="12"
              ry="24"
              fill={fillFor("hamstrings")}
              opacity={opacityFor("hamstrings")}
            />
            <ellipse
              cx="106"
              cy="179"
              rx="12"
              ry="24"
              fill={fillFor("hamstrings")}
              opacity={opacityFor("hamstrings")}
            />
            {/* Calves */}
            <ellipse
              cx="72"
              cy="226"
              rx="9"
              ry="24"
              fill={fillFor("calves")}
              opacity={opacityFor("calves")}
            />
            <ellipse
              cx="108"
              cy="226"
              rx="9"
              ry="24"
              fill={fillFor("calves")}
              opacity={opacityFor("calves")}
            />
            {/* Feet */}
            <ellipse cx="70" cy="256" rx="8" ry="4.5" fill="var(--surface-3)" opacity="0.55" />
            <ellipse cx="110" cy="256" rx="8" ry="4.5" fill="var(--surface-3)" opacity="0.55" />
          </svg>
        </div>
      </div>

      {/* Legend Chips */}
      <div className="muscle-chips">
        {props.primaryMuscles.map((muscle) => (
          <span key={`p-${muscle}`} className="muscle-chip primary">
            <span className="muscle-dot primary" />
            {MUSCLE_LABELS_RU[muscle]}
          </span>
        ))}
        {props.secondaryMuscles
          .filter((m) => !primarySet.has(m))
          .map((muscle) => (
            <span key={`s-${muscle}`} className="muscle-chip secondary">
              <span className="muscle-dot secondary" />
              {MUSCLE_LABELS_RU[muscle]}
            </span>
          ))}
      </div>
    </div>
  )
}
