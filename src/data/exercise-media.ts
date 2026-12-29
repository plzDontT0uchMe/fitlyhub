import type { ExerciseMedia, MuscleKey, ProfileState } from "../types/models"

export const MUSCLE_LABELS_RU: Record<MuscleKey, string> = {
  abdominals: "Пресс",
  abductors: "Отводящие бедра",
  adductors: "Приводящие бедра",
  biceps: "Бицепс",
  calves: "Голень",
  chest: "Грудь",
  forearms: "Предплечья",
  glutes: "Ягодицы",
  hamstrings: "Бицепс бедра",
  lats: "Широчайшие",
  "lower back": "Поясница",
  "middle back": "Середина спины",
  neck: "Шея",
  quadriceps: "Квадрицепсы",
  shoulders: "Плечи",
  traps: "Трапеции",
  triceps: "Трицепс",
}

export const EXERCISE_MEDIA: Record<string, ExerciseMedia> = {
  // Squats / Quads
  squat_bb: {
    dbId: "Barbell_Squat",
    primaryMuscles: ["quadriceps"],
    secondaryMuscles: ["glutes", "hamstrings", "lower back", "calves"],
  },
  hack_squat: {
    dbId: "Hack_Squat",
    primaryMuscles: ["quadriceps"],
    secondaryMuscles: ["glutes", "hamstrings", "calves"],
  },
  hack_c: {
    dbId: "Hack_Squat",
    primaryMuscles: ["quadriceps"],
    secondaryMuscles: ["glutes", "hamstrings", "calves"],
  },
  leg_press: {
    dbId: "Leg_Press",
    primaryMuscles: ["quadriceps"],
    secondaryMuscles: ["glutes", "hamstrings", "calves"],
  },
  leg_press_c: {
    dbId: "Leg_Press",
    primaryMuscles: ["quadriceps"],
    secondaryMuscles: ["glutes", "hamstrings", "calves"],
  },
  z_leg_press: {
    dbId: "Leg_Press",
    primaryMuscles: ["glutes", "quadriceps"],
    secondaryMuscles: ["hamstrings", "adductors"],
  },
  z_one_press: {
    dbId: "Leg_Press",
    primaryMuscles: ["glutes", "quadriceps"],
    secondaryMuscles: ["hamstrings"],
  },
  smith_squat: {
    dbId: "Smith_Machine_Squat",
    primaryMuscles: ["quadriceps"],
    secondaryMuscles: ["glutes", "hamstrings"],
  },
  z_smith_sq: {
    dbId: "Smith_Machine_Squat",
    primaryMuscles: ["glutes", "quadriceps"],
    secondaryMuscles: ["hamstrings"],
  },
  goblet_squat: {
    dbId: "Goblet_Squat",
    primaryMuscles: ["quadriceps"],
    secondaryMuscles: ["glutes", "hamstrings", "abdominals"],
  },
  front_squat: {
    dbId: "Front_Barbell_Squat",
    primaryMuscles: ["quadriceps"],
    secondaryMuscles: ["glutes", "abdominals", "middle back"],
  },
  heel_squat_db: {
    dbId: "Dumbbell_Squat",
    primaryMuscles: ["quadriceps"],
    secondaryMuscles: ["glutes", "hamstrings", "calves"],
  },
  z_bw_sq: {
    dbId: "Dumbbell_Squat",
    primaryMuscles: ["quadriceps", "glutes"],
    secondaryMuscles: ["hamstrings", "abductors"],
  },
  z_sumo_db: {
    dbId: "Plie_Dumbbell_Squat",
    primaryMuscles: ["adductors", "glutes"],
    secondaryMuscles: ["quadriceps", "hamstrings"],
  },
  leg_ext: {
    dbId: "Leg_Extensions",
    primaryMuscles: ["quadriceps"],
    secondaryMuscles: [],
  },

  // Lunges / Unilateral
  bulgarian: {
    dbId: "Smith_Single-Leg_Split_Squat",
    primaryMuscles: ["quadriceps", "glutes"],
    secondaryMuscles: ["hamstrings", "calves"],
  },
  z_bulg: {
    dbId: "Smith_Single-Leg_Split_Squat",
    primaryMuscles: ["glutes", "quadriceps"],
    secondaryMuscles: ["hamstrings"],
  },
  lunges_db: {
    dbId: "Dumbbell_Lunges",
    primaryMuscles: ["quadriceps", "glutes"],
    secondaryMuscles: ["hamstrings", "calves"],
  },
  z_rev_lunge: {
    dbId: "Dumbbell_Lunges",
    primaryMuscles: ["glutes", "quadriceps"],
    secondaryMuscles: ["hamstrings"],
  },
  z_walk_lunge: {
    dbId: "Bodyweight_Walking_Lunge",
    primaryMuscles: ["glutes", "quadriceps"],
    secondaryMuscles: ["hamstrings", "calves"],
  },
  step_ups: {
    dbId: "Dumbbell_Step_Ups",
    primaryMuscles: ["quadriceps", "glutes"],
    secondaryMuscles: ["hamstrings", "calves"],
  },
  z_step_up: {
    dbId: "Dumbbell_Step_Ups",
    primaryMuscles: ["glutes", "quadriceps"],
    secondaryMuscles: ["hamstrings"],
  },
  z_curtsy: {
    dbId: "Crossover_Reverse_Lunge",
    primaryMuscles: ["glutes", "adductors"],
    secondaryMuscles: ["quadriceps", "abductors"],
  },

  // Hinges / Glutes / Hamstrings
  rdl_bb: {
    dbId: "Romanian_Deadlift",
    primaryMuscles: ["hamstrings", "glutes"],
    secondaryMuscles: ["lower back", "forearms"],
  },
  z_rdl_bb: {
    dbId: "Romanian_Deadlift",
    primaryMuscles: ["hamstrings", "glutes"],
    secondaryMuscles: ["lower back"],
  },
  rdl_db: {
    dbId: "Stiff-Legged_Dumbbell_Deadlift",
    primaryMuscles: ["hamstrings", "glutes"],
    secondaryMuscles: ["lower back", "forearms"],
  },
  z_rdl_db: {
    dbId: "Stiff-Legged_Dumbbell_Deadlift",
    primaryMuscles: ["hamstrings", "glutes"],
    secondaryMuscles: ["lower back"],
  },
  z_rdl_one: {
    dbId: "Stiff-Legged_Dumbbell_Deadlift",
    primaryMuscles: ["glutes", "hamstrings"],
    secondaryMuscles: ["lower back", "abdominals"],
  },
  rdl_smith: {
    dbId: "Smith_Machine_Stiff-Legged_Deadlift",
    primaryMuscles: ["hamstrings", "glutes"],
    secondaryMuscles: ["lower back"],
  },
  z_rdl_smith: {
    dbId: "Smith_Machine_Stiff-Legged_Deadlift",
    primaryMuscles: ["hamstrings", "glutes"],
    secondaryMuscles: ["lower back"],
  },
  trap_dl: {
    dbId: "Trap_Bar_Deadlift",
    primaryMuscles: ["quadriceps", "hamstrings", "glutes"],
    secondaryMuscles: ["lower back", "traps", "forearms"],
  },
  conv_dl: {
    dbId: "Barbell_Deadlift",
    primaryMuscles: ["hamstrings", "lower back", "glutes"],
    secondaryMuscles: ["quadriceps", "traps", "forearms"],
  },
  hyperext: {
    dbId: "Hyperextensions_Back_Extensions",
    primaryMuscles: ["glutes", "hamstrings"],
    secondaryMuscles: ["lower back"],
  },
  z_hyper_a: {
    dbId: "Hyperextensions_Back_Extensions",
    primaryMuscles: ["glutes", "hamstrings"],
    secondaryMuscles: ["lower back"],
  },
  z_hyper: {
    dbId: "Hyperextensions_Back_Extensions",
    primaryMuscles: ["glutes", "hamstrings"],
    secondaryMuscles: ["lower back"],
  },
  hip_thrust: {
    dbId: "Barbell_Hip_Thrust",
    primaryMuscles: ["glutes"],
    secondaryMuscles: ["hamstrings", "quadriceps"],
  },
  z_hip_thrust: {
    dbId: "Barbell_Hip_Thrust",
    primaryMuscles: ["glutes"],
    secondaryMuscles: ["hamstrings", "quadriceps"],
  },
  z_hip_db: {
    dbId: "Barbell_Hip_Thrust",
    primaryMuscles: ["glutes"],
    secondaryMuscles: ["hamstrings"],
  },
  z_thrust_c: {
    dbId: "Barbell_Hip_Thrust",
    primaryMuscles: ["glutes"],
    secondaryMuscles: ["hamstrings"],
  },
  z_glute_bridge: {
    dbId: "Barbell_Glute_Bridge",
    primaryMuscles: ["glutes"],
    secondaryMuscles: ["hamstrings", "abductors"],
  },
  leg_curl_a: {
    dbId: "Seated_Leg_Curl",
    primaryMuscles: ["hamstrings"],
    secondaryMuscles: ["calves"],
  },
  leg_curl_seated: {
    dbId: "Seated_Leg_Curl",
    primaryMuscles: ["hamstrings"],
    secondaryMuscles: ["calves"],
  },
  leg_curl_lying: {
    dbId: "Lying_Leg_Curls",
    primaryMuscles: ["hamstrings"],
    secondaryMuscles: ["calves"],
  },
  z_curl_leg: {
    dbId: "Lying_Leg_Curls",
    primaryMuscles: ["hamstrings"],
    secondaryMuscles: ["glutes"],
  },
  z_band_curl: {
    dbId: "Lying_Leg_Curls",
    primaryMuscles: ["hamstrings"],
    secondaryMuscles: ["glutes"],
  },
  z_fitball: {
    dbId: "Ball_Leg_Curl",
    primaryMuscles: ["hamstrings", "glutes"],
    secondaryMuscles: ["abdominals", "lower back"],
  },
  nordic_assist: {
    dbId: "Natural_Glute_Ham_Raise",
    primaryMuscles: ["hamstrings"],
    secondaryMuscles: ["glutes", "calves"],
  },
  z_abd_mach: {
    dbId: "Thigh_Abductor",
    primaryMuscles: ["abductors", "glutes"],
    secondaryMuscles: [],
  },
  z_band_walk: {
    dbId: "Thigh_Abductor",
    primaryMuscles: ["abductors", "glutes"],
    secondaryMuscles: ["quadriceps"],
  },
  z_abd_cable: {
    dbId: "One-Legged_Cable_Kickback",
    primaryMuscles: ["abductors", "glutes"],
    secondaryMuscles: [],
  },
  z_kick_a: {
    dbId: "One-Legged_Cable_Kickback",
    primaryMuscles: ["glutes"],
    secondaryMuscles: ["hamstrings"],
  },
  z_kick_c: {
    dbId: "One-Legged_Cable_Kickback",
    primaryMuscles: ["glutes"],
    secondaryMuscles: ["hamstrings"],
  },
  z_glute_mach: {
    dbId: "Glute_Kickback",
    primaryMuscles: ["glutes"],
    secondaryMuscles: ["hamstrings"],
  },
  z_donkey: {
    dbId: "Glute_Kickback",
    primaryMuscles: ["glutes"],
    secondaryMuscles: ["hamstrings"],
  },

  // Chest
  bench_bb: {
    dbId: "Barbell_Bench_Press_-_Medium_Grip",
    primaryMuscles: ["chest"],
    secondaryMuscles: ["triceps", "shoulders"],
  },
  bench_db: {
    dbId: "Dumbbell_Bench_Press",
    primaryMuscles: ["chest"],
    secondaryMuscles: ["triceps", "shoulders"],
  },
  bench_db_c: {
    dbId: "Dumbbell_Bench_Press",
    primaryMuscles: ["chest"],
    secondaryMuscles: ["triceps", "shoulders"],
  },
  chest_mach: {
    dbId: "Machine_Bench_Press",
    primaryMuscles: ["chest"],
    secondaryMuscles: ["triceps", "shoulders"],
  },
  z_chest_mach: {
    dbId: "Machine_Bench_Press",
    primaryMuscles: ["chest"],
    secondaryMuscles: ["triceps", "shoulders"],
  },
  bench_smith: {
    dbId: "Smith_Machine_Bench_Press",
    primaryMuscles: ["chest"],
    secondaryMuscles: ["triceps", "shoulders"],
  },
  pushups_w: {
    dbId: "Pushups",
    primaryMuscles: ["chest"],
    secondaryMuscles: ["triceps", "shoulders", "abdominals"],
  },
  z_pushups: {
    dbId: "Pushups",
    primaryMuscles: ["chest"],
    secondaryMuscles: ["triceps", "shoulders", "abdominals"],
  },
  incline_db: {
    dbId: "Incline_Dumbbell_Press",
    primaryMuscles: ["chest"],
    secondaryMuscles: ["shoulders", "triceps"],
  },
  z_inc_db: {
    dbId: "Incline_Dumbbell_Press",
    primaryMuscles: ["chest"],
    secondaryMuscles: ["shoulders", "triceps"],
  },
  incline_bb: {
    dbId: "Barbell_Incline_Bench_Press_-_Medium_Grip",
    primaryMuscles: ["chest"],
    secondaryMuscles: ["shoulders", "triceps"],
  },
  incline_smith: {
    dbId: "Smith_Machine_Incline_Bench_Press",
    primaryMuscles: ["chest"],
    secondaryMuscles: ["shoulders", "triceps"],
  },
  incline_mach: {
    dbId: "Leverage_Incline_Chest_Press",
    primaryMuscles: ["chest"],
    secondaryMuscles: ["shoulders", "triceps"],
  },
  dips_chest: {
    dbId: "Dips_-_Chest_Version",
    primaryMuscles: ["chest"],
    secondaryMuscles: ["triceps", "shoulders"],
  },
  pec_deck: {
    dbId: "Butterfly",
    primaryMuscles: ["chest"],
    secondaryMuscles: ["shoulders"],
  },
  z_pec_deck: {
    dbId: "Butterfly",
    primaryMuscles: ["chest"],
    secondaryMuscles: ["shoulders"],
  },
  cable_fly: {
    dbId: "Cable_Crossover",
    primaryMuscles: ["chest"],
    secondaryMuscles: ["shoulders"],
  },

  // Back
  lat_wide: {
    dbId: "Wide-Grip_Lat_Pulldown",
    primaryMuscles: ["lats"],
    secondaryMuscles: ["middle back", "biceps", "forearms"],
  },
  z_lat_wide: {
    dbId: "Wide-Grip_Lat_Pulldown",
    primaryMuscles: ["lats"],
    secondaryMuscles: ["middle back", "biceps"],
  },
  pullups: {
    dbId: "Pullups",
    primaryMuscles: ["lats"],
    secondaryMuscles: ["middle back", "biceps", "forearms"],
  },
  z_grav: {
    dbId: "Band_Assisted_Pull-Up",
    primaryMuscles: ["lats"],
    secondaryMuscles: ["middle back", "biceps"],
  },
  z_band_pull: {
    dbId: "Band_Assisted_Pull-Up",
    primaryMuscles: ["lats", "middle back"],
    secondaryMuscles: ["biceps", "shoulders"],
  },
  lat_neutral: {
    dbId: "V-Bar_Pulldown",
    primaryMuscles: ["lats"],
    secondaryMuscles: ["middle back", "biceps"],
  },
  z_lat_narrow: {
    dbId: "V-Bar_Pulldown",
    primaryMuscles: ["lats"],
    secondaryMuscles: ["middle back", "biceps"],
  },
  z_lat_c: {
    dbId: "V-Bar_Pulldown",
    primaryMuscles: ["lats"],
    secondaryMuscles: ["middle back", "biceps"],
  },
  chinups: {
    dbId: "Chin-Up",
    primaryMuscles: ["lats", "biceps"],
    secondaryMuscles: ["middle back", "forearms"],
  },
  row_bb: {
    dbId: "Bent_Over_Barbell_Row",
    primaryMuscles: ["middle back", "lats"],
    secondaryMuscles: ["biceps", "lower back", "shoulders"],
  },
  row_chest: {
    dbId: "T-Bar_Row_with_Handle",
    primaryMuscles: ["middle back", "lats"],
    secondaryMuscles: ["biceps", "shoulders"],
  },
  z_row_mach: {
    dbId: "T-Bar_Row_with_Handle",
    primaryMuscles: ["middle back", "lats"],
    secondaryMuscles: ["biceps", "shoulders"],
  },
  row_db_one: {
    dbId: "One-Arm_Dumbbell_Row",
    primaryMuscles: ["lats", "middle back"],
    secondaryMuscles: ["biceps", "forearms"],
  },
  z_row_db: {
    dbId: "One-Arm_Dumbbell_Row",
    primaryMuscles: ["lats", "middle back"],
    secondaryMuscles: ["biceps"],
  },
  row_seal: {
    dbId: "Incline_Bench_Pull",
    primaryMuscles: ["middle back", "lats"],
    secondaryMuscles: ["biceps", "shoulders"],
  },
  cable_row_narrow: {
    dbId: "Seated_Cable_Rows",
    primaryMuscles: ["middle back", "lats"],
    secondaryMuscles: ["biceps", "forearms"],
  },
  cable_row_wide: {
    dbId: "Seated_Cable_Rows",
    primaryMuscles: ["middle back", "shoulders"],
    secondaryMuscles: ["lats", "traps", "biceps"],
  },
  z_cable_row: {
    dbId: "Seated_Cable_Rows",
    primaryMuscles: ["middle back", "lats"],
    secondaryMuscles: ["biceps"],
  },
  z_row_wide: {
    dbId: "Seated_Cable_Rows",
    primaryMuscles: ["middle back", "shoulders"],
    secondaryMuscles: ["traps", "lats"],
  },
  pullover_cable: {
    dbId: "Straight-Arm_Pulldown",
    primaryMuscles: ["lats"],
    secondaryMuscles: ["triceps", "abdominals"],
  },
  z_pullover: {
    dbId: "Straight-Arm_Pulldown",
    primaryMuscles: ["lats"],
    secondaryMuscles: ["triceps", "abdominals"],
  },
  aus_pullups: {
    dbId: "Inverted_Row",
    primaryMuscles: ["middle back", "lats"],
    secondaryMuscles: ["biceps", "abdominals"],
  },

  // Shoulders
  lat_raise_db: {
    dbId: "Side_Lateral_Raise",
    primaryMuscles: ["shoulders"],
    secondaryMuscles: ["traps"],
  },
  lat_raise_mach: {
    dbId: "Side_Lateral_Raise",
    primaryMuscles: ["shoulders"],
    secondaryMuscles: ["traps"],
  },
  z_lat_db: {
    dbId: "Side_Lateral_Raise",
    primaryMuscles: ["shoulders"],
    secondaryMuscles: [],
  },
  lat_raise_cable: {
    dbId: "One-Arm_Side_Laterals",
    primaryMuscles: ["shoulders"],
    secondaryMuscles: ["traps"],
  },
  z_lat_cable: {
    dbId: "One-Arm_Side_Laterals",
    primaryMuscles: ["shoulders"],
    secondaryMuscles: [],
  },
  upright_wide: {
    dbId: "Upright_Barbell_Row",
    primaryMuscles: ["shoulders", "traps"],
    secondaryMuscles: ["biceps", "forearms"],
  },
  ohp_db: {
    dbId: "Dumbbell_Shoulder_Press",
    primaryMuscles: ["shoulders"],
    secondaryMuscles: ["triceps", "traps"],
  },
  z_ohp_db: {
    dbId: "Dumbbell_Shoulder_Press",
    primaryMuscles: ["shoulders"],
    secondaryMuscles: ["triceps"],
  },
  ohp_bb: {
    dbId: "Standing_Military_Press",
    primaryMuscles: ["shoulders"],
    secondaryMuscles: ["triceps", "abdominals", "traps"],
  },
  ohp_mach: {
    dbId: "Leverage_Shoulder_Press",
    primaryMuscles: ["shoulders"],
    secondaryMuscles: ["triceps"],
  },
  arnold_press: {
    dbId: "Arnold_Dumbbell_Press",
    primaryMuscles: ["shoulders"],
    secondaryMuscles: ["triceps"],
  },
  face_pull: {
    dbId: "Face_Pull",
    primaryMuscles: ["shoulders", "middle back"],
    secondaryMuscles: ["traps"],
  },
  z_facepull: {
    dbId: "Face_Pull",
    primaryMuscles: ["shoulders", "middle back"],
    secondaryMuscles: ["traps"],
  },
  rev_pec_deck: {
    dbId: "Reverse_Machine_Flyes",
    primaryMuscles: ["shoulders", "middle back"],
    secondaryMuscles: ["traps"],
  },
  z_rev_pec: {
    dbId: "Reverse_Machine_Flyes",
    primaryMuscles: ["shoulders", "middle back"],
    secondaryMuscles: ["traps"],
  },
  rear_delt_db: {
    dbId: "Seated_Bent-Over_Rear_Delt_Raise",
    primaryMuscles: ["shoulders"],
    secondaryMuscles: ["middle back", "traps"],
  },
  z_superman: {
    dbId: "Superman",
    primaryMuscles: ["lower back", "middle back"],
    secondaryMuscles: ["glutes", "shoulders"],
  },

  // Arms
  curl_ez: {
    dbId: "EZ-Bar_Curl",
    primaryMuscles: ["biceps"],
    secondaryMuscles: ["forearms"],
  },
  curl_incline: {
    dbId: "Incline_Dumbbell_Curl",
    primaryMuscles: ["biceps"],
    secondaryMuscles: ["forearms"],
  },
  z_bi_db: {
    dbId: "Incline_Dumbbell_Curl",
    primaryMuscles: ["biceps"],
    secondaryMuscles: ["forearms"],
  },
  curl_cable: {
    dbId: "Standing_Biceps_Cable_Curl",
    primaryMuscles: ["biceps"],
    secondaryMuscles: ["forearms"],
  },
  curl_preacher: {
    dbId: "Preacher_Curl",
    primaryMuscles: ["biceps"],
    secondaryMuscles: ["forearms"],
  },
  hammer_db: {
    dbId: "Hammer_Curls",
    primaryMuscles: ["biceps", "forearms"],
    secondaryMuscles: [],
  },
  hammer_cable: {
    dbId: "Cable_Hammer_Curls_-_Rope_Attachment",
    primaryMuscles: ["biceps", "forearms"],
    secondaryMuscles: [],
  },
  rev_curl_ez: {
    dbId: "Reverse_Barbell_Curl",
    primaryMuscles: ["forearms", "biceps"],
    secondaryMuscles: [],
  },
  tri_oh_cable: {
    dbId: "Triceps_Overhead_Extension_with_Rope",
    primaryMuscles: ["triceps"],
    secondaryMuscles: [],
  },
  skull_ez: {
    dbId: "EZ-Bar_Skullcrusher",
    primaryMuscles: ["triceps"],
    secondaryMuscles: ["forearms"],
  },
  tri_oh_db: {
    dbId: "Standing_Dumbbell_Triceps_Extension",
    primaryMuscles: ["triceps"],
    secondaryMuscles: [],
  },
  z_tri_oh: {
    dbId: "Standing_Dumbbell_Triceps_Extension",
    primaryMuscles: ["triceps"],
    secondaryMuscles: [],
  },
  tri_pushdown: {
    dbId: "Triceps_Pushdown",
    primaryMuscles: ["triceps"],
    secondaryMuscles: [],
  },
  z_tri_push: {
    dbId: "Triceps_Pushdown",
    primaryMuscles: ["triceps"],
    secondaryMuscles: [],
  },
  dips_mach: {
    dbId: "Dip_Machine",
    primaryMuscles: ["triceps"],
    secondaryMuscles: ["chest", "shoulders"],
  },
  close_bench: {
    dbId: "Close-Grip_Barbell_Bench_Press",
    primaryMuscles: ["triceps"],
    secondaryMuscles: ["chest", "shoulders"],
  },

  // Core, Calves & Cardio
  cable_crunch: {
    dbId: "Cable_Crunch",
    primaryMuscles: ["abdominals"],
    secondaryMuscles: [],
  },
  leg_raise: {
    dbId: "Hanging_Leg_Raise",
    primaryMuscles: ["abdominals"],
    secondaryMuscles: ["forearms"],
  },
  ab_wheel: {
    dbId: "Ab_Roller",
    primaryMuscles: ["abdominals"],
    secondaryMuscles: ["shoulders", "lats"],
  },
  z_deadbug: {
    dbId: "Dead_Bug",
    primaryMuscles: ["abdominals"],
    secondaryMuscles: ["lower back"],
  },
  z_plank: {
    dbId: "Plank",
    primaryMuscles: ["abdominals"],
    secondaryMuscles: ["shoulders", "glutes", "lower back"],
  },
  z_crunch: {
    dbId: "Crunches",
    primaryMuscles: ["abdominals"],
    secondaryMuscles: [],
  },
  z_core_home: {
    dbId: "Crunches",
    primaryMuscles: ["abdominals"],
    secondaryMuscles: ["quadriceps"],
  },
  calf_stand: {
    dbId: "Standing_Calf_Raises",
    primaryMuscles: ["calves"],
    secondaryMuscles: [],
  },
  calf_press: {
    dbId: "Calf_Press_On_The_Leg_Press_Machine",
    primaryMuscles: ["calves"],
    secondaryMuscles: [],
  },
  calf_seat: {
    dbId: "Seated_Calf_Raise",
    primaryMuscles: ["calves"],
    secondaryMuscles: [],
  },
  z_incline_walk: {
    dbId: "Walking_Treadmill",
    primaryMuscles: ["glutes", "calves"],
    secondaryMuscles: ["hamstrings", "quadriceps"],
  },
  z_elliptical: {
    dbId: "Elliptical_Trainer",
    primaryMuscles: ["quadriceps", "glutes"],
    secondaryMuscles: ["hamstrings", "calves"],
  },
  z_bike: {
    dbId: "Bicycling",
    primaryMuscles: ["quadriceps"],
    secondaryMuscles: ["hamstrings", "calves", "glutes"],
  },
}

export function getExerciseMedia(
  exerciseId: string,
  profileState?: ProfileState,
): ExerciseMedia | null {
  const builtin = EXERCISE_MEDIA[exerciseId]
  if (builtin) return builtin
  const custom = profileState?.customExercises.find((ex) => ex.id === exerciseId)
  if (!custom) return null
  return {
    dbId: "",
    primaryMuscles: custom.primaryMuscles,
    secondaryMuscles: custom.secondaryMuscles,
  }
}

export function getExerciseAnimUrl(dbId: string): string {
  return `./exercises/${dbId}/anim.webp`
}

export function getExerciseThumbUrl(dbId: string): string {
  return `./exercises/${dbId}/thumb.webp`
}

export function getExerciseImageUrl(dbId: string, frame: 0 | 1): string {
  return frame === 0 ? getExerciseThumbUrl(dbId) : getExerciseAnimUrl(dbId)
}
