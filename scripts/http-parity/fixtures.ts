// Fixed PostgREST rows for the public catalog routes. The shapes mirror the
// requests the baseline build made against Supabase (recorded 2026-11-30):
//   GET  exercises?select=equipment...                      (equipment-types)
//   GET  exercise_categories?select=id,name,description...  (exercise-categories)
//   HEAD exercises?select=id&category_id=eq.X... count=exact (per-category count)
//   GET  exercises?select=primary_muscles,secondary_muscles (muscle-groups)
//   GET  exercises?select=id,name,...,exercise_categories!inner(name) count=exact (search)

export const categories = [
  { id: 'back', name: 'Back', description: 'Back exercises' },
  { id: 'chest', name: 'Chest', description: 'Chest exercises' },
  { id: 'legs', name: 'Legs', description: null },
]

export const categoryCounts: Record<string, number> = { back: 3, chest: 2, legs: 1 }

export const equipmentRows = [
  { equipment: 'barbell' },
  { equipment: 'body weight' },
  { equipment: 'dumbbell' },
  { equipment: 'barbell' },
]

export const muscleRows = [
  { primary_muscles: ['lats', 'biceps'], secondary_muscles: ['forearms'] },
  { primary_muscles: ['chest'], secondary_muscles: ['triceps', 'deltoids'] },
  { primary_muscles: ['quadriceps'], secondary_muscles: [] },
]

export const exerciseRows = [
  {
    id: '0001',
    name: 'Barbell row',
    category_id: 'back',
    tracking_type: 'strength',
    force: 'pull',
    level: 'intermediate',
    mechanic: 'compound',
    equipment: 'barbell',
    primary_muscles: ['lats'],
    secondary_muscles: ['biceps'],
    instructions: ['Hinge at the hip.', 'Row to the navel.'],
    gif_path: null,
    preview_image_path: null,
    created_by: null,
    created_at: '2026-01-01T00:00:00+00:00',
    updated_at: '2026-01-01T00:00:00+00:00',
    exercise_categories: { name: 'Back' },
  },
  {
    id: '0002',
    name: 'Push-up',
    category_id: 'chest',
    tracking_type: 'strength',
    force: 'push',
    level: 'beginner',
    mechanic: 'compound',
    equipment: 'body weight',
    primary_muscles: ['chest'],
    secondary_muscles: ['triceps'],
    instructions: ['Lower the chest to the floor.', 'Press back up.'],
    gif_path: null,
    preview_image_path: null,
    created_by: null,
    created_at: '2026-01-01T00:00:00+00:00',
    updated_at: '2026-01-01T00:00:00+00:00',
    exercise_categories: { name: 'Chest' },
  },
]

export const stubError = {
  code: 'XX000',
  message: 'parity stub error',
  details: null,
  hint: null,
}
