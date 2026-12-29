export type ProfileId = "dima" | "zhenya"
export type ThemeMode = "dark" | "light"
export type DayKey = "A" | "B" | "C"
export type LevelKey = "start" | "mid" | "goal"
export type MeasureMode = "stage1" | "ideal"
export type TabId = "workouts" | "stepper" | "calendar" | "progress" | "coach"
export type AccentPreset = "auto" | "cobalt" | "coral" | "emerald" | "amber"
export type ExerciseDifficulty = "beginner" | "intermediate" | "advanced"
export type ExerciseEquipment =
  | "barbell"
  | "dumbbell"
  | "machine"
  | "cable"
  | "bodyweight"
  | "band"
  | "cardio"
export type ExerciseMechanic = "compound" | "isolation" | "cardio"

export interface ExerciseGuide {
  difficulty: ExerciseDifficulty
  difficultyNote: string
  equipment: ExerciseEquipment
  mechanic: ExerciseMechanic
  tempo: string
  tempoPhases: [number, number, number]
  breathing: string
  steps: string[]
  beginnerTips: string[]
  commonMistakes: string[]
  videoQuery: string
}

export type MuscleKey =
  | "abdominals"
  | "abductors"
  | "adductors"
  | "biceps"
  | "calves"
  | "chest"
  | "forearms"
  | "glutes"
  | "hamstrings"
  | "lats"
  | "lower back"
  | "middle back"
  | "neck"
  | "quadriceps"
  | "shoulders"
  | "traps"
  | "triceps"

export type ExerciseWeightRange = Record<LevelKey, [number, number]>
export type ExerciseBwText = Record<LevelKey, string>

export interface ExerciseDef {
  id: string
  name: string
  sets: number
  reps: string
  rest: number
  rir: string
  w?: ExerciseWeightRange
  bwText?: ExerciseBwText
  unit?: string
  cue: string
  isCustom?: boolean
}

export interface ExerciseMedia {
  dbId: string
  primaryMuscles: MuscleKey[]
  secondaryMuscles: MuscleKey[]
}

export interface SlotPool {
  muscle: string
  volGroup: string
  options: ExerciseDef[]
}

export interface MeasurementValues {
  weight: number
  height: number
  age: number
  neck: number
  shoulders: number
  chest: number
  waist: number
  sides: number
  glutes: number
  biceps: number
  forearm: number
  wrist: number
  thigh: number
  calf: number
  ankle: number
}

export type MeasurementKey = keyof MeasurementValues

export interface ProfileConfig {
  id: ProfileId
  displayName: string
  shortGoal: string
  title: string
  goalWeightLabel: string
  baseWeight: number
  modeLabels: [string, string]
  dayLabels: Record<DayKey, string>
  volGroups: string[]
  defaultMeasurements: MeasurementValues
  daySlots: Record<DayKey, string[]>
  pools: Record<string, SlotPool>
}

export interface CustomExerciseOverride {
  sets?: number
  reps?: string
  rest?: number
  rir?: string
  coachNote?: string
}

export interface UserCustomExercise {
  id: string
  slot: string
  name: string
  sets: number
  reps: string
  rest: number
  rir: string
  unit?: string
  cue: string
  primaryMuscles: MuscleKey[]
  secondaryMuscles: MuscleKey[]
}

export interface SetLog {
  id: string
  weightKg: number | null
  reps: number | null
  rir: number | null
  completed: boolean
  isWarmup?: boolean
  completedAt?: string
}

export interface ActiveWorkoutExercise {
  slot: string
  exerciseId: string
  exerciseName: string
  unit?: string
  sets: SetLog[]
  note?: string
}

export interface ActiveWorkoutDraft {
  day: DayKey
  startedAt: string
  note: string
  exercises: ActiveWorkoutExercise[]
}

export interface WorkoutLog {
  id: string
  profileId: ProfileId
  date: string
  day: DayKey
  startedAt: string
  finishedAt: string
  durationMin: number
  totalTonnageKg: number
  totalSets: number
  note: string
  exercises: ActiveWorkoutExercise[]
  prs: string[]
}

export interface MeasurementEntry {
  id: string
  profileId: ProfileId
  date: string
  isBaseline?: boolean
  note?: string
  values: MeasurementValues
}

export type ActivityType = "stepper" | "group_class" | "posture" | "steps" | "cardio"

export type StepperPace = "easy" | "normal" | "brisk"

export interface ActiveStepperSession {
  status: "running" | "paused"
  startedAt: string
  lastResumedAt: number | null
  accumulatedSec: number
  pace: StepperPace
}

export interface ActivityEntry {
  id: string
  profileId: ProfileId
  date: string
  type: ActivityType
  label: string
  durationMin?: number
  steps?: number
  caloriesEst?: number
  note?: string
}

export interface NutritionOverride {
  kcalDelta?: number
  coachTip?: string
  updatedAt?: string
}

export interface AiCoachSlotChange {
  slot: string
  selectExerciseId?: string
  sets?: number
  reps?: string
  restSec?: number
  rir?: string
  recommendedWeightKg?: number
  coachNote?: string
}

export interface AiCoachPatchV1 {
  version: 1
  profileId: ProfileId
  summary: string
  slotChanges?: AiCoachSlotChange[]
  nutrition?: {
    kcalDelta?: number
    coachTip?: string
  }
  weeklyFocus?: string[]
}

export interface TouchedSlotSnapshot {
  slot: string
  prevSelection?: string
  prevTargetId: string
  prevOverrideExisted: boolean
  prevOverride?: CustomExerciseOverride
  prevMyWeightExisted: boolean
  prevMyWeight?: string
}

export interface PatchSnapshot {
  touchedSlots?: TouchedSlotSnapshot[]
  prevNutritionOverride?: NutritionOverride
  prevWeeklyFocus?: string[]
  selections?: Record<string, string>
  overrides?: Record<string, CustomExerciseOverride>
  myWeights?: Record<string, string>
  nutritionOverride?: NutritionOverride
  weeklyFocus?: string[]
}

export interface AppliedPatchRecord {
  id: string
  appliedAt: string
  patch: AiCoachPatchV1
  previousSnapshot: PatchSnapshot
}

export interface ProfileState {
  day: DayKey
  level: LevelKey
  measureMode: MeasureMode
  selections: Record<string, string>
  myWeights: Record<string, string>
  overrides: Record<string, CustomExerciseOverride>
  customExercises: UserCustomExercise[]
  activeDrafts: Partial<Record<DayKey, ActiveWorkoutDraft>>
  workoutLogs: WorkoutLog[]
  measurements: MeasurementValues
  measurementsHistory: MeasurementEntry[]
  activities: ActivityEntry[]
  stepperGoalMin: number
  activeStepper: ActiveStepperSession | null
  nutritionOverride?: NutritionOverride
  weeklyFocus: string[]
  appliedPatches: AppliedPatchRecord[]
}

export interface AppState {
  version: 3
  theme: ThemeMode
  accentPreset: AccentPreset
  beginnerMode: boolean
  soundEnabled: boolean
  activeProfile: ProfileId
  profiles: Record<ProfileId, ProfileState>
}

export interface SwCacheStatus {
  cached: number
  total: number
  ready: boolean
  warming: boolean
}
