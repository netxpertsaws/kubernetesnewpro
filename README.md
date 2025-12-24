# KTT — Kubernetes TroubleShoot Tutor (Mode-based)

This repository is a minimal, deployable implementation of your **Kubernetes Troubleshooting Blueprint** with five operating modes:

- **On-call** (production-safe triage)
- **Teaching** (mentor-style)
- **Exam/Lab** (assessment)
- **RCA/Postmortem** (incident analysis)
- **Research/Upgrade** (deep technical)

It ships with:
- A **Web UI** (Next.js) under `apps/web`
- A **Backend API** (Express) under `apps/api`
- Shared types/schemas under `packages/shared`
- Mode prompts under `packages/prompts`
- OpenAI (primary) + Gemini (optional) integrations under `packages/model-adapter` (heuristic fallback works without a key)

## Quick start (Docker)

```bash
cd k8s-troubleshoot-tutor
cp .env.example .env
# (optional) edit .env and set GEMINI_API_KEY (preferred) or OPENAI_API_KEY

docker compose up -d --build
```

Open:
- Web UI: `http://<server>`

## Local dev (pnpm)

```bash
corepack enable
pnpm install
# runs TypeScript watchers for packages + API + Web
pnpm dev
```

Then open:
- Web UI: `http://localhost:3000`
- API: `http://localhost:8080/health`

## API

- `GET /health`
- `POST /triage`

Example request:

```json
{
  "mode": "oncall",
  "message": "Pods are CrashLoopBackOff",
  "context": { "namespace": "payments", "workload": "api", "k8sVersion": "1.29" },
  "artifacts": { "describe": "<paste kubectl outputs>" }
}
```

## Deploy to AWS EC2 (Ubuntu)

### 1) EC2 prerequisites

- Instance type: `t3.small`+ (recommended `t3.medium` if you enable LLM calls)
- Storage: 20–30 GB
- Security Group inbound:
  - TCP 22 from your IP (SSH)
  - TCP 80 from `0.0.0.0/0` (Web)
  - (Optional) TCP 8080 from your IP (direct API access)

### 2) Install Docker + Compose

```bash
sudo apt-get update
sudo apt-get install -y ca-certificates curl gnupg
sudo install -m 0755 -d /etc/apt/keyrings
curl -fsSL https://download.docker.com/linux/ubuntu/gpg | sudo gpg --dearmor -o /etc/apt/keyrings/docker.gpg
sudo chmod a+r /etc/apt/keyrings/docker.gpg

echo \
  "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.gpg] https://download.docker.com/linux/ubuntu \
  $(. /etc/os-release && echo $VERSION_CODENAME) stable" | \
  sudo tee /etc/apt/sources.list.d/docker.list > /dev/null

sudo apt-get update
sudo apt-get install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
sudo usermod -aG docker $USER
newgrp docker
```

### 3) Copy code to EC2

Option A: upload the provided zip and unzip:

```bash
sudo apt-get install -y unzip
unzip k8s-troubleshoot-tutor.zip
cd k8s-troubleshoot-tutor
```

### 4) Configure environment

```bash
cp .env.example .env
nano .env
# set GEMINI_API_KEY (preferred) or OPENAI_API_KEY if you want LLM-powered triage
```

### 5) Run

```bash
docker compose up -d --build
```

### 6) Health checks

```bash
curl -s http://localhost/api/health || true
curl -s http://localhost/api/health
```

Open the UI:
- `http://<EC2_PUBLIC_IP>/`

## Operational “find-outs” checklist

Before using in production:

1) **Cluster context you will support**: EKS/AKS/GKE? versions? CNI/CSI? CoreDNS config?
2) **Incident safety controls**: who can approve disruptive actions? what is the rollback standard?
3) **Artifacts pipeline**: decide how you will collect and store evidence (kubectl, logs, metrics, traces).
4) **Data handling**: avoid pasting secrets. API has best-effort redaction, but treat all inputs as sensitive.
5) **Reliability**: add request limits, auth, and observability (metrics/logs) before exposing publicly.

## Notes

- Provider selection order:
  1) OpenAI if `OPENAI_API_KEY` is set
  2) Gemini if `GEMINI_API_KEY` (or `GOOGLE_API_KEY`) is set
  3) Otherwise: heuristic triage
- The Web UI calls the API via Nginx under `/api/*`.

## Deploy to Vercel (All-in-one: Web + API)

This repository is a pnpm workspace monorepo. The Next.js app is under `apps/web`.

### 1) Create a GitHub repo
- Commit and push this repository to GitHub.
- Do **not** commit `.env` or any secrets.

### 2) Import to Vercel
In Vercel:
- **Framework**: Next.js
- **Root Directory**: `.` (repo root)
- **Build Command**: `pnpm run vercel-build`
- **Install Command**: `pnpm install --frozen-lockfile=false`

### 3) Environment variables (Vercel → Project Settings)
Set:
- `OPENAI_API_KEY` = your OpenAI API key
Optional:
- `OPENAI_MODEL` = `gpt-4o-mini` (recommended default)
- `OPENAI_STRUCTURED_MODEL` = `gpt-4o-mini`
- `OPENAI_DISABLE_STRUCTURED` = `1` (disable structured outputs if needed)

### 4) Endpoints
- `POST /api/triage`
- `GET  /api/health`

### Local dev
```bash
pnpm install
pnpm --filter @ktt/web dev
```
