import { z } from 'zod';

export const ParsedActivityItemSchema = z.object({
  title: z.string().max(120).optional(),
  local_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  duration_min: z.number().positive().max(1440).optional(),
  distance: z.number().nonnegative().max(1000).optional(),
  distance_unit: z.enum(['mi', 'km']).optional(),
  avg_power_w: z.number().positive().max(2000).optional(),
  avg_hr_bpm: z.number().int().min(40).max(230).optional(),
  rpe: z.number().int().min(1).max(10).optional(),
  indoor: z.boolean().optional(),
  notes: z.string().max(500).optional(),
});

export const ParsedMeasurementItemSchema = z.object({
  type_code: z.enum(['weight_kg', 'sleep_hours', 'resting_hr_bpm', 'hrv_ms', 'soreness', 'note']),
  value: z.number().optional(),
  unit: z.enum(['lb', 'kg', 'h', 'bpm', 'ms', 'score']).optional(),
  text_value: z.string().max(400).optional(),
  local_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
});

export const EmailReplyParseSchema = z.object({
  intent: z.enum(['log', 'catchup', 'adjust_plan', 'status_query', 'pause', 'forbidden', 'unclear']),
  activities: z.array(ParsedActivityItemSchema).max(5).default([]),
  measurements: z.array(ParsedMeasurementItemSchema).max(5).default([]),
  adjust_plan: z
    .object({
      reason: z.enum(['travel', 'weather', 'fatigue', 'illness', 'schedule']),
      changes: z.string().max(300),
      move_from: z.string().max(32).optional(),
      move_to: z.string().max(32).optional(),
    })
    .optional(),
  status_question: z.string().max(300).optional(),
  pause_days: z.number().int().min(1).max(90).optional(),
  forbidden_action: z.enum(['delete_my_data', 'export_my_data', 'connect_source', 'change_email']).optional(),
  clarifying_question: z.string().max(200).optional(),
  summary: z.string().max(240),
});

export type EmailReplyParse = z.infer<typeof EmailReplyParseSchema>;
