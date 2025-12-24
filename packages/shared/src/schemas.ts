import { z } from 'zod';

export const ModeSchema = z.enum(['oncall', 'teaching', 'exam', 'rca', 'research']);

export const SeveritySchema = z.enum(['info', 'low', 'medium', 'high', 'critical']);
export const ConfidenceSchema = z.enum(['high', 'medium', 'low', 'uncertain']);

export const ClusterContextSchema = z
  .object({
    clusterName: z.string().optional(),
    namespace: z.string().optional(),
    workload: z.string().optional(),
    k8sVersion: z.string().optional(),
    distro: z.enum(['upstream', 'eks', 'aks', 'gke', 'openshift', 'unknown']).optional(),
    cloud: z.enum(['aws', 'azure', 'gcp', 'onprem', 'unknown']).optional(),
    region: z.string().optional(),
    timeWindow: z.string().optional()
  })
  .optional();

export const ArtifactsSchema = z
  .object({
    events: z.string().optional(),
    describe: z.string().optional(),
    logs: z.string().optional(),
    manifests: z.string().optional(),
    metrics: z.string().optional(),
    notes: z.string().optional()
  })
  .optional();

export const TriageRequestSchema = z.object({
  mode: ModeSchema,
  userMessage: z.string().min(1),
  context: ClusterContextSchema,
  artifacts: ArtifactsSchema
});

export const TriageCardSchema = z.object({
  title: z.string(),
  symptoms: z.array(z.string()),
  hypotheses: z.array(
    z.object({
      label: z.string(),
      confidence: ConfidenceSchema,
      rationale: z.string()
    })
  ),
  tests: z.array(
    z.object({
      cmd: z.string(),
      expected: z.string().optional(),
      safe: z.boolean()
    })
  ),
  actions: z.array(
    z.object({
      cmd: z.string(),
      risk: SeveritySchema,
      rollback: z.array(z.string()),
      requires: z.array(z.string()).optional()
    })
  )
});

export const TriageResponseSchema = z.object({
  mode: ModeSchema,
  summary: z.string(),
  confidence: ConfidenceSchema,
  nextQuestions: z.array(z.string()).optional(),
  triageCards: z.array(TriageCardSchema),
  rawModelText: z.string().optional()
});
