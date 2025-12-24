import { type Mode, type TriageResponse } from "@ktt/shared";

function hasAny(text: string, patterns: string[]): boolean {
  const t = text.toLowerCase();
  return patterns.some((p) => t.includes(p.toLowerCase()));
}

function base(mode: Mode): TriageResponse {
  return {
    mode,
    confidence: "uncertain",
    summary:
      "Insufficient information to confirm the root cause. Provide events/describe/logs for a precise triage.",
    triageCards: [],
    evidenceUsed: [],
    nextArtifactsNeeded: [
      "kubectl get pods -A -o wide",
      "kubectl get events -A --sort-by=.lastTimestamp | tail -n 50",
      "kubectl describe pod <pod> -n <ns>",
      "kubectl logs <pod> -n <ns> --all-containers --tail=200"
    ]
  };
}

function looksLikeQuestion(text: string): boolean {
  const t = text.trim().toLowerCase();
  if (!t) return false;
  if (t.includes("?")) return true;
  return (
    t.startsWith("what ") ||
    t.startsWith("why ") ||
    t.startsWith("how ") ||
    t.startsWith("when ") ||
    t.startsWith("where ") ||
    t.startsWith("explain ") ||
    t.startsWith("define ") ||
    t.startsWith("difference ") ||
    t.startsWith("compare ") ||
    t.startsWith("tell me ")
  );
}

function knowledgeFallback(mode: Mode, text: string): TriageResponse {
  const t = text.toLowerCase();
  const out = base(mode);
  out.confidence = "medium";
  out.nextArtifactsNeeded = [];
  out.evidenceUsed = ["Heuristic knowledge mode (no cluster artifacts, no LLM)"];

  // Minimal built-in explanations for common concepts.
  const faq: Array<{ k: string[]; title: string; answer: string; quiz: string[] }> = [
    {
      k: ["pod"],
      title: "Pod",
      answer:
        "A Pod is the smallest deployable unit in Kubernetes: one or more containers that share the same network namespace (IP/ports) and can share volumes. Pods are usually managed by higher-level controllers (Deployment/StatefulSet/DaemonSet) rather than created directly.",
      quiz: [
        "Q1: Why do multiple containers in a Pod share the same IP?",
        "Q2: Name two controllers that create Pods.",
        "Q3 (MCQ): A Pod restart count increases because: (A) Node reboot (B) Container exits (C) Service has no endpoints (D) Ingress misroutes"
      ]
    },
    {
      k: ["deployment"],
      title: "Deployment",
      answer:
        "A Deployment manages stateless application Pods via ReplicaSets. It provides declarative updates (rolling updates), rollout history, and rollback. You define the desired state (image, replicas, strategy) and Kubernetes reconciles it.",
      quiz: [
        "Q1: What object does a Deployment create to manage Pods?",
        "Q2: What command shows rollout history?",
        "Q3 (MCQ): RollingUpdate controls: (A) node scheduling (B) pod updates (C) storage provisioning (D) DNS resolution"
      ]
    },
    {
      k: ["service"],
      title: "Service",
      answer:
        "A Service provides a stable virtual IP/DNS name to access a set of Pods selected by labels. Common types are ClusterIP (internal), NodePort, and LoadBalancer. Services route to endpoints (Pod IPs) when selectors match.",
      quiz: [
        "Q1: What creates the list of endpoints behind a Service?",
        "Q2: When would you use LoadBalancer type?",
        "Q3 (MCQ): If a Service has no endpoints, likely causes include: (A) selector mismatch (B) PVC pending (C) HPA disabled (D) Ingress annotation"
      ]
    },
    {
      k: ["ingress"],
      title: "Ingress",
      answer:
        "Ingress defines HTTP/HTTPS routing rules to Services. An Ingress Controller (e.g., NGINX, ALB, Traefik) must be installed to implement those rules. Ingress typically handles host/path routing and TLS termination.",
      quiz: [
        "Q1: Why does an Ingress resource not work without an Ingress Controller?",
        "Q2: Where is TLS configured for Ingress?",
        "Q3 (MCQ): Ingress routes traffic to: (A) nodes (B) pods directly (C) services (D) namespaces"
      ]
    }
  ];

  const hit = faq.find((f) => f.k.some((kw) => t.includes(kw)));
  if (hit) {
    out.summary =
      `Heuristic answer (no OPENAI_API_KEY / LLM): ${hit.title}.\n\n` +
      hit.answer +
      (mode === "exam" ? "\n\nPractice questions:\n" + hit.quiz.join("\n") : "");
    out.triageCards = [
      {
        title: "Answer",
        symptoms: [],
        hypotheses: [],
        checks: [],
        safeActions: [],
        riskyActions: []
      }
    ];
    return out;
  }

  out.summary =
    "Heuristic mode can only answer a small set of built-in Kubernetes concepts. For full Q&A and Lab/Exam behavior, set OPENAI_API_KEY and retry.";
  out.confidence = "low";
  return out;
}

export function heuristicTriage(params: { mode: Mode; text: string }): TriageResponse {
  const { mode, text } = params;
  const t = text || "";
  const out = base(mode);

  const isCrashLoop = hasAny(t, ["crashloopbackoff", "crash loop", "exit code"]);
  const isImagePull = hasAny(t, ["imagepullbackoff", "errimagepull", "pull image", "image pull"]);
  const isPendingSched = hasAny(t, ["failedscheduling", "insufficient", "pending"]);
  const isNodeNotReady = hasAny(t, ["nodenotready", "notready", "kubelet stopped", "cni"]);
  const isDns = hasAny(t, ["coredns", "servfail", "dns", "no such host", "i/o timeout"]);
  const isPvc = hasAny(t, ["pvc", "persistentvolumeclaim", "pending", "csi", "volumeattach", "mount"]);

  // If user is asking a knowledge question (and this isn't clearly an incident), provide a basic answer.
  const incidentCue = hasAny(t, ["error", "failed", "timeout", "backoff", "notready", "oomkilled", "503", "5xx"]);
  if (!isCrashLoop && !isImagePull && !isPendingSched && !isNodeNotReady && !isDns && !isPvc) {
    if (mode !== "oncall" && looksLikeQuestion(t) && !incidentCue) {
      return knowledgeFallback(mode, t);
    }
  }

  if (isCrashLoop) {
    out.summary =
      "Detected CrashLoopBackOff pattern. Primary suspects: app crash, missing config/secret, failed health checks, or dependency failure.";
    out.confidence = "low";
    out.triageCards = [
      {
        title: "CrashLoopBackOff triage",
        symptoms: ["Pod restarting repeatedly", "CrashLoopBackOff"],
        hypotheses: [
          "Application process exits (runtime error, misconfig, missing env)",
          "Startup/Readiness/Liveness probe failing",
          "Dependency unreachable (DB/DNS/network policy)",
          "OOMKilled or resource constraints"
        ],
        checks: [
          "kubectl describe pod <pod> -n <ns>",
          "kubectl logs <pod> -n <ns> --previous --all-containers --tail=200",
          "kubectl get pod <pod> -n <ns> -o jsonpath='{.status.containerStatuses[*].lastState.terminated}'",
          "kubectl get events -n <ns> --sort-by=.lastTimestamp | tail -n 30"
        ],
        safeActions: [
          "If OOMKilled: raise memory request/limit or investigate memory leak",
          "If probe failing: verify probe path/port and app startup time",
          "If config missing: confirm referenced ConfigMap/Secret exists"
        ],
        riskyActions: [
          {
            action: "Roll back last deployment (only if change is suspected)",
            risk: "medium",
            rollback: ["kubectl rollout redo deploy/<name> -n <ns>"]
          }
        ]
      }
    ];
    out.evidenceUsed = ["Keyword match: CrashLoopBackOff"].concat(out.evidenceUsed);
    return out;
  }

  if (isImagePull) {
    out.summary =
      "Detected image pull failure pattern. Primary suspects: wrong image tag, registry auth, network egress/DNS, or rate limiting.";
    out.confidence = "low";
    out.triageCards = [
      {
        title: "ImagePullBackOff triage",
        symptoms: ["ErrImagePull / ImagePullBackOff"],
        hypotheses: [
          "Image name/tag does not exist",
          "Registry auth missing or invalid imagePullSecret",
          "Node cannot reach registry (DNS/egress/proxy)",
          "Registry throttling/rate limiting"
        ],
        checks: [
          "kubectl describe pod <pod> -n <ns> | sed -n '/Events/,$p'",
          "kubectl get pod <pod> -n <ns> -o jsonpath='{.spec.imagePullSecrets}'",
          "kubectl get secret <pull-secret> -n <ns> -o yaml",
          "Check node egress/DNS policies (if restricted environments)"
        ],
        safeActions: [
          "Fix image reference (repo/tag/digest)",
          "Attach correct imagePullSecret to ServiceAccount or Pod",
          "Validate registry connectivity from nodes"
        ],
        riskyActions: []
      }
    ];
    out.evidenceUsed = ["Keyword match: ImagePullBackOff"].concat(out.evidenceUsed);
    return out;
  }

  if (isPendingSched) {
    out.summary =
      "Detected scheduling blockage (Pending/FailedScheduling). Primary suspects: insufficient resources, taints/tolerations, affinity/anti-affinity, or quota.";
    out.confidence = "low";
    out.triageCards = [
      {
        title: "Scheduling/Pending triage",
        symptoms: ["Pod Pending", "FailedScheduling"],
        hypotheses: [
          "Insufficient CPU/Memory",
          "Taints not tolerated",
          "Node/pod affinity constraints",
          "Namespace quota exceeded"
        ],
        checks: [
          "kubectl describe pod <pod> -n <ns>",
          "kubectl get nodes -o wide",
          "kubectl describe node <node>",
          "kubectl get resourcequota -n <ns> -o wide"
        ],
        safeActions: [
          "Reduce requests or scale node group/cluster",
          "Add tolerations (only if appropriate)",
          "Adjust affinity rules"
        ],
        riskyActions: []
      }
    ];
    out.evidenceUsed = ["Keyword match: FailedScheduling/Pending"].concat(out.evidenceUsed);
    return out;
  }

  if (isNodeNotReady) {
    out.summary =
      "Detected node health/network pattern (NotReady/CNI). Primary suspects: kubelet/runtime issues, disk pressure, CNI failures, or cloud node networking.";
    out.confidence = "low";
    out.triageCards = [
      {
        title: "Node NotReady / CNI triage",
        symptoms: ["Node NotReady"],
        hypotheses: [
          "kubelet not reporting status",
          "Container runtime unhealthy",
          "Disk pressure / filesystem full",
          "CNI plugin failure"
        ],
        checks: [
          "kubectl describe node <node>",
          "kubectl get pods -n kube-system -o wide",
          "Check kubelet + runtime logs on the node (journalctl)"
        ],
        safeActions: [
          "If disk pressure: free disk / rotate logs",
          "If kubelet down: restart kubelet (maintenance window)"
        ],
        riskyActions: [
          {
            action: "Cordon and drain node (only if cluster has capacity)",
            risk: "high",
            rollback: ["kubectl uncordon <node>"]
          }
        ]
      }
    ];
    out.evidenceUsed = ["Keyword match: NotReady/CNI"].concat(out.evidenceUsed);
    return out;
  }

  if (isDns) {
    out.summary =
      "Detected DNS resolution failures (CoreDNS/SERVFAIL/timeouts). Primary suspects: CoreDNS issues, upstream DNS, network policies, or node resolv.conf.";
    out.confidence = "low";
    out.triageCards = [
      {
        title: "DNS/CoreDNS triage",
        symptoms: ["DNS failures", "SERVFAIL", "no such host", "i/o timeout"],
        hypotheses: [
          "CoreDNS pods unhealthy or overloaded",
          "Upstream DNS unreachable",
          "NetworkPolicy blocking DNS",
          "Node resolver misconfigured"
        ],
        checks: [
          "kubectl -n kube-system get deploy,pod -l k8s-app=kube-dns -o wide",
          "kubectl -n kube-system logs deploy/coredns --tail=200",
          "kubectl -n <ns> run -it --rm dnsutils --image=registry.k8s.io/e2e-test-images/jessie-dnsutils:1.3 -- nslookup kubernetes.default",
          "Check NetworkPolicy in namespace for UDP/TCP 53"
        ],
        safeActions: [
          "If CoreDNS overloaded: scale CoreDNS replicas",
          "Fix upstream DNS reachability from nodes"
        ],
        riskyActions: []
      }
    ];
    out.evidenceUsed = ["Keyword match: DNS/CoreDNS"].concat(out.evidenceUsed);
    return out;
  }

  if (isPvc) {
    out.summary =
      "Detected storage/PVC issues. Primary suspects: StorageClass mismatch, CSI controller errors, volume attachment/mount failures, or quota.";
    out.confidence = "low";
    out.triageCards = [
      {
        title: "PVC/CSI triage",
        symptoms: ["PVC Pending", "Mount/Attach errors"],
        hypotheses: [
          "StorageClass not found or misconfigured",
          "CSI controller/node plugin failing",
          "Cloud volume limits or attachment conflicts",
          "Permissions / mount options"
        ],
        checks: [
          "kubectl get pvc -n <ns>",
          "kubectl describe pvc <pvc> -n <ns>",
          "kubectl get storageclass",
          "kubectl -n kube-system get pods | egrep -i 'csi|ebs|azure|gce'"
        ],
        safeActions: [
          "Fix StorageClass name/parameters",
          "Check CSI controller logs for explicit errors"
        ],
        riskyActions: []
      }
    ];
    out.evidenceUsed = ["Keyword match: PVC/CSI"].concat(out.evidenceUsed);
    return out;
  }

  return out;
}
