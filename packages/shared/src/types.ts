import { z } from "zod";

export const ModeSchema = z.enum(["oncall", "teaching", "exam", "rca", "research"]);
export type Mode = z.infer<typeof ModeSchema>;

export const KttContextSchema = z
  .object({
    clusterName: z.string().optional(),
    cloud: z.enum(["EKS", "AKS", "GKE", "Kubeadm", "OpenShift", "Other"]).optional(),
    k8sVersion: z.string().optional(),
    namespace: z.string().optional(),
    workload: z.string().optional(),
    timeWindow: z.string().optional(),
    severity: z.enum(["sev1", "sev2", "sev3", "unknown"]).optional()
  })
  .default({});

export type KttContext = z.infer<typeof KttContextSchema>;

export const ArtifactBundleSchema = z
  .object({
    events: z.string().optional(),
    describe: z.string().optional(),
    logs: z.string().optional(),
    yaml: z.string().optional(),
    metrics: z.string().optional()
  })
  .default({});

export type ArtifactBundle = z.infer<typeof ArtifactBundleSchema>;

export const TriageRequestSchema = z.object({
  mode: ModeSchema,
  message: z.string().min(1),
  context: KttContextSchema.optional(),
  artifacts: ArtifactBundleSchema.optional()
});

export type TriageRequest = z.infer<typeof TriageRequestSchema>;

export const ConfidenceSchema = z.enum(["high", "medium", "low", "uncertain"]);
export type Confidence = z.infer<typeof ConfidenceSchema>;

export const TriageCardSchema = z.object({
  title: z.string(),
  symptoms: z.array(z.string()),
  hypotheses: z.array(z.string()),
  checks: z.array(z.string()),
  safeActions: z.array(z.string()),
  riskyActions: z.array(
    z.object({
      action: z.string(),
      risk: z.enum(["medium", "high"]),
      rollback: z.array(z.string())
    })
  )
});

export type TriageCard = z.infer<typeof TriageCardSchema>;

export const TriageResponseSchema = z.object({
  mode: ModeSchema,
  confidence: ConfidenceSchema,
  summary: z.string(),
  triageCards: z.array(TriageCardSchema),
  evidenceUsed: z.array(z.string()),
  nextArtifactsNeeded: z.array(z.string())
});

export type TriageResponse = z.infer<typeof TriageResponseSchema>;
