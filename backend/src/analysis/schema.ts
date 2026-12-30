import { z } from 'zod';
import { categories, defectTypes } from '../../../shared/analysis.js';
import { statuses } from '../../../shared/report.js';

const bounded = (limit: number) => z.string().max(limit);

export const attemptSchema = z.object({
  status: bounded(40),
  duration: z.number().nonnegative(),
  retry: z.number().int().nonnegative().max(100),
  error: bounded(8192).optional(),
  stack: bounded(16384).optional(),
  log: bounded(16384).optional(),
  references: z.array(bounded(255)).max(30),
});

export const testSchema = z.object({
  id: z.number().int().positive(),
  title: bounded(300),
  file: bounded(300),
  project: bounded(100),
  browser: bounded(80).optional(),
  status: z.enum(statuses),
  duration: z.number().nonnegative(),
  attempts: z.array(attemptSchema).max(100),
});

export const artifactSchema = z.object({
  name: bounded(255),
  kind: z.enum(['image', 'log', 'trace']),
  size: z.number().int().nonnegative(),
  preview: bounded(16384).optional(),
  testId: z.number().int().positive().optional(),
});

export const analyzeRequestSchema = z.object({
  test: testSchema,
  artifacts: z.array(artifactSchema).max(30).default([]),
  runId: z.number().int().positive().optional(),
});

export const diagnosisSchema = z.object({
  category: z.enum(categories),
  defectType: z.enum(defectTypes),
  explanation: z.string().min(1).max(2000),
  rootCause: z.string().min(1).max(2000),
  evidence: z.array(z.string().min(1).max(500)).min(1).max(8),
  steps: z.array(z.string().min(1).max(400)).min(1).max(8),
  suggestedFix: z.string().max(2000).nullable(),
  confidence: z.number().min(0).max(100),
  alternatives: z.array(z.string().min(1).max(400)).max(6),
});

export type Diagnosis = z.infer<typeof diagnosisSchema>;
export type AnalyzeRequest = z.infer<typeof analyzeRequestSchema>;

export const diagnosisJsonSchema = {
  type: 'object',
  additionalProperties: false,
  required: [
    'category',
    'defectType',
    'explanation',
    'rootCause',
    'evidence',
    'steps',
    'suggestedFix',
    'confidence',
    'alternatives',
  ],
  properties: {
    category: { type: 'string', enum: [...categories] },
    defectType: { type: 'string', enum: [...defectTypes] },
    explanation: { type: 'string' },
    rootCause: { type: 'string' },
    evidence: { type: 'array', items: { type: 'string' } },
    steps: { type: 'array', items: { type: 'string' } },
    suggestedFix: { type: ['string', 'null'] },
    confidence: { type: 'number' },
    alternatives: { type: 'array', items: { type: 'string' } },
  },
} as const;
