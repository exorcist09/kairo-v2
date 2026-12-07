<div align="center">

# Kairo

Kairo is a visual workflow automation platform and job scheduler designed to make building and running automations simple.


</div>

---

<p align="center">
  <img width="48%" height="400" alt="Screenshot From 2026-09-24 05-16-47" src="https://github.com/user-attachments/assets/3b215614-0808-4686-8eaf-79a4a11b9e71" />
  <img width="48%" height="400" alt="Screenshot From 2026-09-24 05-18-04" src="https://github.com/user-attachments/assets/1ef8392c-5276-456b-9895-b6df65ae14d7" />
</p>


---

## Why Kairo?

Traditional automation tools often require users to manually configure every step.

Kairo combines:

**Visual workflows + scheduling + execution infrastructure + AI**

to create a system where users can either build workflows visually or describe what they want and let **KAI** help construct the automation.

---

## KAI — AI Agent

**KAI** is the AI agent inside Kairo, accessible directly in the workspace through an interactive floating assistant widget featuring a smooth macOS Genie-style canvas animation.

Instead of manually creating every step of a workflow, you can simply describe what you want KAI to do in natural language.

KAI can interpret the request and help turn it into an executable workflow.

The goal is to make workflow automation **instruction-driven rather than configuration-heavy**.

---

## Features

### Workflow Builder

* Visual drag-and-drop workflow editor
* Interactive node and edge management with React Flow (`@xyflow/react`)
* Categorized node palette (Triggers, Logic & Code, AI Models, and Integrations/Actions)
* Workflow validation before execution
* Real-time workflow updates
* Automatic workflow saving
* Flexible workflow configuration

### Workflow Management

* Create, update, rename (with inline actions menu), and delete workflows
* Execution logs and historical `WorkflowExecution` tracking (status, duration, credits consumed, and error details)
* Workflow state management (`DRAFT`, `ONGOING`, `COMPLETED`, `FAILED`)
* Real-time Worker Telemetry panel inspecting per-node inputs, outputs, and execution states

### Scheduling, Execution & Real-Time Telemetry

* Job scheduling
* Background workflow execution
* Queue-based processing powered by BullMQ and Redis
* Retry mechanisms (on demand)
* Workflow execution tracking
* Live node-by-node execution streaming via Socket.io (`workflow:node:start`, `workflow:node:success`, `workflow:node:error`, `workflow:execution:complete`, `workflow:execution:failed`)

### Analytics & Usage Tracking

* Overview analytics dashboard with total workflows, daily execution counts, day-over-day percentage change, and success rate tracking
* Time-range execution trend charts (**Today**, **7 Days**, **30 Days**)

### Credits & Billing

* Credit-based execution metering calculated dynamically from workflow node costs
* Atomic credit deduction and full `CreditLedger` audit trail (`PURCHASE`, `USAGE`, `REFUND`, `MONTHLY_FREE_RESET`)
* Preconfigured credit packs (`FREE_TIER`, `SMALL`, `MEDIUM`, `LARGE`, `CUSTOM`) with Razorpay checkout and payment signature verification

### Authentication, Credentials & Security

* JWT-based authentication (access & refresh tokens with cookie and bearer support)
* Secure login and signup flows
* Password hashing with bcrypt
* Protected routes and APIs
* User-level workflow isolation
* Encrypted-at-rest style Credentials Vault UI with value masking, reveal toggles, and per-user isolation
* User profile management with customizable avatar selection

---

## How Kairo Works

Kairo follows a simple pipeline:

```mermaid
flowchart LR
    A[User] --> B[Workflow Builder]
    B --> C[Workflow Definition]
    C --> D[Workflow Validation]
    D --> E[Scheduler / Queue]
    E --> F[Workflow Executor]
    F --> G[Execution Logs]
    G --> H[Dashboard]

    K[KAI<br/>AI Agent] --> B
    K --> C
```

Users visually build a workflow, Kairo validates the workflow graph, schedules or queues the job, and the executor processes the workflow step-by-step while streaming live node status back to the editor canvas and worker panel.

---

## Workflow Execution

Workflows are represented as **directed graphs** consisting of nodes and edges.

Each node represents an operation, while edges define how execution moves between nodes.

Example:

```mermaid
flowchart TD
    A[Trigger] --> B[Fetch Data]
    B --> C[Transform]
    C --> D{Condition}
    D -->|True| E[Success]
    D -->|False| F[Failure]
```

The executor traverses this graph from root starting nodes (nodes without incoming edges), passes upstream node outputs into downstream `ExecutionContext` inputs, persists node outputs, and executes nodes according to the workflow definition.

---

## Supported Nodes & Credit Costs

| Category | Node | Description | Credit Cost |
|---|---|---|---|
| **I/O & Triggers** | `INPUT_TRIGGER` | Provide initial text prompt or structured data | 0 |
| **I/O & Triggers** | `OUTPUT` | Collect and return workflow final results | 0 |
| **I/O & Triggers** | `HTTP_TRIGGER` | Trigger via HTTP or make outbound REST API requests | 0 |
| **I/O & Triggers** | `WEBHOOK_TRIGGER` | Receive incoming payloads from external services | 0 |
| **I/O & Triggers** | `BROWSER_TRIGGER` | Automate Playwright headless browser navigation | 1 |
| **AI Models** | `CLAUDE_EXECUTER` | Anthropic Claude reasoning & text generation | 3 |
| **AI Models** | `OPENAI_EXECUTER` | OpenAI GPT completion & reasoning | 3 |
| **AI Models** | `GEMINI_EXECUTER` | Google Gemini multimodal intelligence | 2 |
| **Actions & Integrations** | `POSTGRES_EXECUTER` | Execute PostgreSQL queries, updates, and transactions | 2 |
| **Actions & Integrations** | `EMAIL_EXECUTER` | Deliver transactional emails via SMTP (Nodemailer) | 1 |
| **Actions & Integrations** | `SLACK_EXECUTER` | Post automated messages to Slack channels | 1 |
| **Actions & Integrations** | `GOOGLE_FORM_EXECUTER` | Submit responses or extract Google Form questions | 1 |
| **Logic & Code** *(Editor Palette)* | `IF_ELSE_EXECUTER` / `SWITCH_EXECUTER` / `CODE_EXECUTER` | Conditional branching, multi-case routing, and custom JS logic | 0 |

---

## Algorithms & Data Structures

Kairo uses several core concepts for workflow management and execution:

* **Directed Graphs** — workflows are represented as nodes and edges
* **Graph Traversal** — used to determine execution flow
* **Execution Trees** — used for branching and conditional execution strategies
* **Queues** — used for background job processing
* **Node & Edge Graph Management** — powered by React Flow

These concepts allow Kairo to model complex automation pipelines while keeping workflow execution structured and predictable.

---

## Tech Stack

| Category | Technologies |
|---|---|
| **Frontend** | Next.js (v16), TypeScript, React (v19), React Flow (`@xyflow/react`), Zustand, TanStack Query, Zod, Axios, TailwindCSS (v4), Recharts, Socket.io Client, Phosphor Icons, `html-to-image`, Biome |
| **Backend** | Bun, Node.js, Express.js (v5), Prisma ORM (v7), Socket.io, BullMQ |
| **AI & Automation** | Anthropic SDK (`@anthropic-ai/sdk`), OpenAI SDK (`openai`), Google Generative AI (`@google/generative-ai`), Playwright, Google APIs, Nodemailer |
| **Database & Cache** | PostgreSQL, Supabase, Redis (`ioredis`) |
| **Authentication, Security & Payments** | JWT, bcrypt, Passport, Arctic, Razorpay |
| **Infrastructure** | Docker, Docker Compose |
| **Testing** | Unit Testing, Playwright E2E Testing |

---

## Project Structure

```text
kairo-v2/
│
├── backend/                  # Express 5 + Bun API server, Prisma ORM, BullMQ workers & Socket.io
│   ├── analytics/            # Execution metrics & overview analytics service/routes
│   ├── auth/                 # JWT authentication (register, login, logout)
│   ├── billing/              # Credit plans, ledger history & Razorpay payment verification
│   ├── credentials/          # Per-user API keys & service credentials management
│   ├── execution/            # Graph execution engine, executor registry & node executors
│   ├── lib/                  # Prisma client, Redis, Socket.io & Razorpay initialization
│   ├── prisma/               # PostgreSQL schema, migrations & credit plan seed script
│   ├── profile/              # User profile, avatar, email & password endpoints
│   ├── queues/               # BullMQ workflow execution queue & background worker
│   ├── workflows/            # Workflow CRUD, rename & editor state persistence
│   ├── app.ts                # Express application & route mounting
│   ├── server.ts             # HTTP + Socket.io server entrypoint
│   └── docker-compose.yml    # Local Redis container configuration
│
├── frontend/                 # Next.js 16 + React 19 + React Flow visual workspace
│   ├── public/               # Logos, auth artwork & user avatars
│   └── src/
│       ├── api/              # Axios client & modular API services
│       ├── app/              # Next.js App Router pages ((auth), (dashboard), editor, payment)
│       ├── editor/           # React Flow canvas, topbar, node sidebar & live worker telemetry
│       ├── lib/              # Socket.io client singleton
│       ├── pages/            # Dashboard views (Home, Workflows, Credentials, Billing, Settings, Notifications)
│       ├── shared/           # Sidebar, modals, skeletons & Kai AI Assistant widget
│       ├── utils/            # Auth helpers & node/credit constants
│       └── zusstore/         # Zustand state stores
│
├── kairo.mp4                 # Product walkthrough video
└── README.md
```

---

## Getting Started

### Prerequisites

* Node.js
* Bun or npm
* PostgreSQL / Supabase
* Redis (local or via Docker)
* Git
* Docker (optional)

### Clone the Repository

```bash
git clone https://github.com/exorcist09/kairo-v2.git
cd kairo-v2
```

### Install Dependencies

Install dependencies separately for both `backend` and `frontend`:

```bash
# Install backend dependencies
cd backend
bun install

# Install frontend dependencies
cd ../frontend
bun install
```

### Environment Variables

#### Backend (`backend/.env`)

```env
PORT=8000
DATABASE_URL=your_postgresql_connection_string
JWT_SECRET=your_secret_key
REDIS_URL=redis://localhost:6379
RAZORPAY_KEY_ID=your_razorpay_key_id
RAZORPAY_KEY_SECRET=your_razorpay_key_secret
SENTRY_DSN=your_sentry_dsn
```

#### Frontend (`frontend/.env.local`)

```env
NEXT_PUBLIC_API_URL=http://localhost:8000/api
NEXT_PUBLIC_RAZORPAY_KEY_ID=your_razorpay_key_id
```

### Infrastructure & Database Setup

Start Redis (optional if you have a local/managed Redis instance):

```bash
cd backend
docker compose up -d
```

Push/migrate the Prisma schema, generate the client, and seed default credit plans:

```bash
cd backend
bunx prisma migrate deploy
bunx prisma generate
bun prisma/seeds.ts
```

### Run the Application

#### Start Backend

```bash
cd backend
bun run dev
```

The backend API and Socket.io server will start on `http://localhost:8000` (or the `PORT` configured in `backend/.env`).

#### Start Frontend

```bash
cd frontend
bun run dev
```

The frontend application will be available at `http://localhost:3000`.

---

## API Overview

| Prefix | Purpose |
|---|---|
| `GET /api/health` | Service health check |
| `/api/auth` | User registration, login, and logout |
| `/api/me`, `/api/update*` | Profile, avatar, email, and password management |
| `/api/workflows` | Workflow CRUD, rename, editor state save (`POST /:id/save`), and execution (`POST /:id/execute`) |
| `/api/credentials` | List, save, and delete stored service credentials |
| `/api/billing` | Credit plans, balance, ledger history, Razorpay order creation, and payment verification |
| `/api/analytics` | Overview analytics summary and execution trend series |

---

## License

This project is currently under development.
