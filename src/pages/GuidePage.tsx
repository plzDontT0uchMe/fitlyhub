import {
  IconBook,
  IconChevronRight,
  IconDumbbell,
  IconFlame,
  IconSettings,
  IconTarget,
} from "../components/Icons"
import { GUIDE_CONTENT } from "../data/guide-content"
import { calculateNutrition } from "../domain/body-metrics"
import type { ProfileConfig, ProfileState } from "../types/models"

interface GuidePageProps {
  profileCfg: ProfileConfig
  profileState: ProfileState
  onOpenSettings: () => void
}

function stripLeadingIndex(title: string): string {
  return title.replace(/^\d+\.\s*/, "")
}

export function GuidePage(props: GuidePageProps) {
  const cfg = props.profileCfg
  const ps = props.profileState
  const content = GUIDE_CONTENT[cfg.id]
  const nutrition = calculateNutrition(cfg.id, ps.measurements, ps.nutritionOverride)

  return (
    <div>
      {/* Academy Hero Banner */}
      <div className="page-hero">
        <img
          src="./art/hero-academy.webp"
          alt=""
          className="page-hero-bg"
          aria-hidden="true"
        />
        <div className="page-hero-scrim" aria-hidden="true" />
        <div className="page-hero-content">
          <div className="page-hero-kicker">
            <IconBook size={13} />
            <span>База знаний</span>
          </div>
          <div className="page-hero-title">Академия и питание</div>
          <div className="page-hero-sub">
            {cfg.displayName} · {cfg.title}
          </div>
        </div>
      </div>

      {/* 1. Nutrition & Macros */}
      <div className="card">
        <div className="card-title">
          <span style={{ display: "inline-flex", alignItems: "center", gap: 7 }}>
            <IconFlame size={16} />
            <span>
              {cfg.id === "dima"
                ? "Питание и КБЖУ (объём + рельеф)"
                : "Питание и КБЖУ (мягкий дефицит)"}
            </span>
          </span>
          {nutrition.kcalDelta !== 0 && (
            <span className="pill pill-hi">
              ИИ: {nutrition.kcalDelta > 0 ? "+" : ""}
              {nutrition.kcalDelta} ккал
            </span>
          )}
        </div>
        <div className="card-sub">{nutrition.subText}</div>

        <div className="macro-grid">
          <div className="macro-box">
            <div className="macro-k">Калории</div>
            <div className="macro-v">{nutrition.targetKcal}</div>
            <div className="macro-s">{nutrition.kcalHint}</div>
          </div>
          <div className="macro-box">
            <div className="macro-k">Белок</div>
            <div className="macro-v">{nutrition.proteinG} г</div>
            <div className="macro-s">{nutrition.proteinHint}</div>
          </div>
          <div className="macro-box">
            <div className="macro-k">Жиры</div>
            <div className="macro-v">{nutrition.fatG} г</div>
            <div className="macro-s">{nutrition.fatHint}</div>
          </div>
          <div className="macro-box">
            <div className="macro-k">Углеводы</div>
            <div className="macro-v">{nutrition.carbsG} г</div>
            <div className="macro-s">{nutrition.carbsHint}</div>
          </div>
        </div>

        {nutrition.coachTip && (
          <div className="coach-note-banner" style={{ marginBottom: 10 }}>
            <strong>Совет ИИ-тренера по питанию:</strong> {nutrition.coachTip}
          </div>
        )}

        <ul className="info-list">
          {content.nutritionNotes.map((b, idx) => (
            <li key={idx}>
              <strong>{b.lead}</strong> {b.text}
            </li>
          ))}
        </ul>
      </div>

      {/* 2. Diagnostics */}
      <div className="card">
        <div className="card-title">
          <span style={{ display: "inline-flex", alignItems: "center", gap: 7 }}>
            <IconTarget size={16} />
            <span>{stripLeadingIndex(content.diagnostics.title)}</span>
          </span>
        </div>
        <ul className="info-list">
          {content.diagnostics.bullets.map((b, idx) => (
            <li key={idx}>
              <strong>{b.lead}</strong> {b.text}
            </li>
          ))}
        </ul>
      </div>

      {/* 3. Technique, Tempo & Rest */}
      <div className="card">
        <div className="card-title">
          <span style={{ display: "inline-flex", alignItems: "center", gap: 7 }}>
            <IconBook size={16} />
            <span>{stripLeadingIndex(content.technique.title)}</span>
          </span>
        </div>
        <ul className="info-list">
          {content.technique.bullets.map((b, idx) => (
            <li key={idx}>
              <strong>{b.lead}</strong> {b.text}
            </li>
          ))}
        </ul>
      </div>

      {/* 4. Weight Standards */}
      <div className="card">
        <div className="card-title">
          <span style={{ display: "inline-flex", alignItems: "center", gap: 7 }}>
            <IconDumbbell size={16} />
            <span>{stripLeadingIndex(content.standardsTitle)}</span>
          </span>
        </div>
        {content.standardsSub && <div className="card-sub">{content.standardsSub}</div>}
        <div className="std-table-wrap">
          <table className="std-table">
            <thead>
              <tr>
                <th>Упражнение</th>
                <th>Старт</th>
                <th>{content.standardsTargetHeader}</th>
              </tr>
            </thead>
            <tbody>
              {content.standards.map((row) => (
                <tr key={row.exercise}>
                  <td>{row.exercise}</td>
                  <td>{row.start}</td>
                  <td>{row.target}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* 5. Settings, Offline Cache & Backup Link Card */}
      <button
        type="button"
        className="settings-link-card"
        onClick={props.onOpenSettings}
      >
        <span
          style={{
            display: "inline-flex",
            alignItems: "center",
            justifyContent: "center",
            width: 38,
            height: 38,
            borderRadius: 10,
            background: "var(--accent-soft)",
            color: "var(--accent)",
            flexShrink: 0,
          }}
        >
          <IconSettings size={20} />
        </span>
        <div style={{ flex: 1, minWidth: 0, textAlign: "left" }}>
          <div style={{ fontSize: 14, fontWeight: 750, color: "var(--text)" }}>
            Настройки, офлайн-кэш и бэкап
          </div>
          <div style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 2 }}>
            Профиль, цвета темы, офлайн-кэш анимаций и JSON-бэкап теперь в
            Настройках
          </div>
        </div>
        <IconChevronRight size={18} />
      </button>
    </div>
  )
}
