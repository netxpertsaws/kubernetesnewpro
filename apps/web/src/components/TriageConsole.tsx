"use client";

import { useMemo, useState } from "react";
import type { Mode, TriageResponse } from "@ktt/shared";

const MODES: Array<{ id: Mode; label: string }> = [
  { id: "oncall", label: "On-call" },
  { id: "teaching", label: "Teaching" },
  { id: "exam", label: "Lab/Exam" },
  { id: "rca", label: "RCA/Postmortem" },
  { id: "research", label: "Research/Upgrade" }
];

export default function TriageConsole() {
    const apiUrl = "/api";

  const [mode, setMode] = useState<Mode>("oncall");
  const [message, setMessage] = useState("Pods are CrashLoopBackOff in namespace payments. Service returning 503.");
  const [namespace, setNamespace] = useState("payments");
  const [workload, setWorkload] = useState("api");
  const [k8sVersion, setK8sVersion] = useState("1.29");
  const [artifacts, setArtifacts] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<TriageResponse | null>(null);

  async function submit() {
    setLoading(true);
    setError(null);
    setResult(null);

    try {
      const res = await fetch(`${apiUrl}/triage`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode,
          message,
          context: {
            namespace,
            workload,
            k8sVersion
          },
          artifacts: {
            // For MVP, accept a single pasted blob and store under "describe".
            describe: artifacts
          }
        })
      });

      if (!res.ok) {
        const txt = await res.text();
        throw new Error(`API ${res.status}: ${txt}`);
      }

      const json = (await res.json()) as TriageResponse;
      setResult(json);
    } catch (e: any) {
      setError(e?.message ?? "Unknown error");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="grid">
      <div className="card">
        <h1 style={{ marginTop: 0, marginBottom: 8 }}>Triage console</h1>
        <p className="small" style={{ marginTop: 0 }}>
          Choose a mode, describe the issue or question, and optionally paste artifacts.
        </p>
<div style={{ display: "grid", gap: 12 }}>
          <div>
            <label>Mode</label>
            <select value={mode} onChange={(e) => setMode(e.target.value as Mode)}>
              {MODES.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label>Message</label>
            <textarea value={message} onChange={(e) => setMessage(e.target.value)} />
            <div className="small">Describe the symptom and impact. Add exact error lines if possible.</div>
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 12 }}>
            <div>
              <label>Namespace</label>
              <input value={namespace} onChange={(e) => setNamespace(e.target.value)} />
            </div>
            <div>
              <label>Workload</label>
              <input value={workload} onChange={(e) => setWorkload(e.target.value)} />
            </div>
            <div>
              <label>K8s version</label>
              <input value={k8sVersion} onChange={(e) => setK8sVersion(e.target.value)} />
            </div>
          </div>

          <div>
            <label>Artifacts (paste outputs)</label>
            <textarea
              value={artifacts}
              onChange={(e) => setArtifacts(e.target.value)}
              placeholder={`Paste any of these:\n- kubectl describe pod ...\n- kubectl get events ...\n- kubectl logs ...\n- YAML manifests\n\nMVP: you can paste everything here.`}
            />
          </div>

          <button onClick={submit} disabled={loading}>
            {loading ? "Running triage..." : "Run triage"}
          </button>

          {error ? (
            <div className="card" style={{ borderColor: "rgba(249, 115, 22, 0.35)", background: "rgba(249, 115, 22, 0.08)" }}>
              <b>Error</b>
              <div className="small" style={{ marginTop: 6 }}>
                {error}
              </div>
            </div>
          ) : null}
        </div>
      </div>

      <div className="stack">
      <div className="card">
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
          <h2 style={{ margin: 0 }}>Output</h2>
          {result ? <span className="badge badgeLight">Confidence: {result.confidence}</span> : <span className="badge badgeLight">Idle</span>}
        </div>

        {!result ? (
          <p className="small">Run a triage request to see structured output here.</p>
        ) : (
          <>
            <p>{result.summary}</p>

            {result.evidenceUsed?.length ? (
              <>
                <h3>Evidence used</h3>
                <ul>
                  {result.evidenceUsed.map((e, i) => (
                    <li key={i}>{e}</li>
                  ))}
                </ul>
              </>
            ) : null}

            {result.triageCards?.length ? (
              <>
                <h3>Triage cards</h3>
                {result.triageCards.map((c, idx) => (
                  <div key={idx} className="card" style={{ background: "#fbfcff" }}>
                    <b>{c.title}</b>

                    <div style={{ display: "grid", gap: 10, marginTop: 10 }}>
                      {c.symptoms?.length ? (
                        <div>
                          <div className="small"><b>Symptoms</b></div>
                          <ul>
                            {c.symptoms.map((s, i) => (
                              <li key={i}>{s}</li>
                            ))}
                          </ul>
                        </div>
                      ) : null}

                      {c.hypotheses?.length ? (
                        <div>
                          <div className="small"><b>Hypotheses</b></div>
                          <ul>
                            {c.hypotheses.map((h, i) => (
                              <li key={i}>{h}</li>
                            ))}
                          </ul>
                        </div>
                      ) : null}

                      {c.checks?.length ? (
                        <div>
                          <div className="small"><b>Fast verification (commands)</b></div>
                          <pre>{c.checks.join("\n")}</pre>
                        </div>
                      ) : null}

                      {c.safeActions?.length ? (
                        <div>
                          <div className="small"><b>Safe next actions</b></div>
                          <ul>
                            {c.safeActions.map((a, i) => (
                              <li key={i}>{a}</li>
                            ))}
                          </ul>
                        </div>
                      ) : null}

                      {c.riskyActions?.length ? (
                        <div>
                          <div className="small"><b>Risky actions (use caution)</b></div>
                          <ul>
                            {c.riskyActions.map((a, i) => (
                              <li key={i}>
                                <b>{a.action}</b> (risk: {a.risk})
                                {a.rollback?.length ? (
                                  <div className="small" style={{ marginTop: 4 }}>
                                    Rollback: {a.rollback.join("; ")}
                                  </div>
                                ) : null}
                              </li>
                            ))}
                          </ul>
                        </div>
                      ) : null}
                    </div>
                  </div>
                ))}
              </>
            ) : null}

            {result.nextArtifactsNeeded?.length ? (
              <>
                <h3>Need these artifacts next</h3>
                <pre>{result.nextArtifactsNeeded.join("\n")}</pre>
              </>
            ) : null}
          </>
        )}

        <div className="small" style={{ marginTop: 14 }}>
          API endpoint: <code>{apiUrl}</code>
        </div>
      </div>
  <div className="card">
    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
      <h2 style={{ margin: 0 }}>Visual guides</h2>
      <span className="badge badgeLight">Quick reference</span>
    </div>
    <p className="small" style={{ marginTop: 10 }}>
      Useful mental models for Kubernetes troubleshooting — architecture, pod lifecycle, and a safe triage flow.
    </p>

    <div className="imgGrid" style={{ marginTop: 12 }}>
      <figure className="imgCard">
        <img src="/illustrations/k8s-architecture.svg" alt="Kubernetes architecture overview" />
        <figcaption className="small"><b>Kubernetes architecture</b> — control plane, worker node, and datapath.</figcaption>
      </figure>

      <figure className="imgCard">
        <img src="/illustrations/pod-lifecycle.svg" alt="Pod lifecycle and common failure points" />
        <figcaption className="small"><b>Pod lifecycle</b> — Pending, Running, CrashLoopBackOff, and what to check.</figcaption>
      </figure>

      <figure className="imgCard">
        <img src="/illustrations/triage-flow.svg" alt="Safe troubleshooting flow" />
        <figcaption className="small"><b>Safe triage flow</b> — evidence first, verify, then act with rollback.</figcaption>
      </figure>
    </div>
  </div>

</div>

    </div>
  );
}
