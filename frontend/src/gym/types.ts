export type WeightUnit = "kg" | "lb";

export type GymSettings = {
  weightUnit: WeightUnit;
  weeklyTarget: number;
};

export type PlanExercise = {
  name: string;
  targetSets: number;
  targetReps: number;
  targetWeight: number;
};

export type GymPlan = {
  id?: string;
  weekday: number;
  label: string;
  isRestDay: boolean;
  exercises: PlanExercise[];
  notes: string;
};

export type WorkoutSet = {
  reps: number;
  weight: number;
  completed: boolean;
};

export type WorkoutExercise = {
  name: string;
  completed: boolean;
  sets: WorkoutSet[];
};

export type GymWorkout = {
  id?: string;
  date: string;
  title: string;
  isRestDay: boolean;
  completed: boolean;
  durationMinutes: number;
  notes: string;
  exercises: WorkoutExercise[];
  volume: number;
};

export type BodyWeightEntry = {
  id: string;
  date: string;
  weight: number;
  notes: string;
};

export type PersonalRecord = {
  exercise: string;
  maxWeight: number;
  bestReps: number;
  bestSetDate: string;
  bestVolume: number;
  bestVolumeDate: string;
  estimated1RM: number;
  e1rmDate: string;
  sessionCount: number;
  lastDate: string;
};

export type GymCalendarDay = {
  date: string;
  weekday: number;
  label: string;
  isRestDay: boolean;
  planned: boolean;
  logged: boolean;
  completed: boolean;
  exerciseCount: number;
  volume: number;
  future: boolean;
};

export type GymOverview = {
  today: string;
  month: string;
  settings: GymSettings;
  plans: GymPlan[];
  todayWorkout: GymWorkout | null;
  stats: {
    workoutsThisWeek: number;
    weeklyTarget: number;
    totalWorkouts: number;
    streak: number;
    totalVolumeWeek: number;
    totalVolumeAllTime: number;
    latestWeight: number | null;
    latestWeightDate: string | null;
    weightDelta30d: number | null;
  };
  prs: PersonalRecord[];
  calendar: GymCalendarDay[];
  recentWorkouts: GymWorkout[];
  bodyWeights: BodyWeightEntry[];
  progress: {
    weeklyVolume: Array<{
      weekStart: string;
      label: string;
      workouts: number;
      volume: number;
    }>;
    exercises: string[];
    selectedExercise: string;
    exerciseSeries: Array<{
      date: string;
      maxWeight: number;
      maxReps: number;
      volume: number;
    }>;
  };
};
