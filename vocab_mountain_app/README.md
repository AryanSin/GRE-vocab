# Vocab Mountain 🏔️

A full-stack, spaced-repetition vocabulary testing platform modeled after the **GregMat Vocab Mountain** methodology. Tests your retention across 34 cumulative groups (1,020 high-frequency GRE words) with instant keyboard-driven grading, persistent progress tracking, and word definitions.

---

## 📸 Features & User Interface

- **Cumulative Day Progression**: Day 1 through Day 34. For Day $N$, test all words from Groups $1 \dots N$ (e.g. Day 8 tests Groups 1–8 = 240 words).
- **Physical Keypad & Shortcuts**:
  - `G`: Mark as **Known** (Applies green pastel `#E6F9EE` and advances)
  - `R`: Mark as **Forgot / To Review** (Applies red pastel `#FEE4E2` and advances)
  - `W`: **Reset** word color / rating
  - `D`: Toggle **Definition** modal (rich HTML with POS, definitions, examples, and purple synonyms)
  - `S`: **Speak** word pronunciation (AWS Polly MP3 audio playback)
  - `B`: Toggle **Bookmark**
  - `↑` / `↓` / `←` / `→`: Navigate between words and group columns
  - `Esc`: Close definition dialog
- **Live Retention Metrics**: Real-time counter of Known, To Review, Left, dual-color split progress bar, and graded tally (`240/240 graded`).
- **Personal Word Notes & Etymology**:
  - Add and edit custom memory hooks, mnemonics, or roots in the definition modal.
  - Automatically seeded with initial notes from CSV (45+ words pre-populated with roots and connections).
  - Auto-saves on blur or via the **Save Note** button, with a visual indicator (`📝`) on words with notes in the mountain grid.
  - Safe editing: Keyboard shortcuts (`G`, `R`, etc.) automatically pause while typing inside the notes textarea.
- **Flexible Group Word Shuffling**:
  - **Per-Group Shuffle**: Click `🔀 Shuffle` in any group header to randomize word order for that specific group.
  - **Global Shuffle**: Click `🔀 Shuffle All` in the toolbar or choose `Shuffled (Random)` in the Order dropdown.
- **Color & Progress Reset Controls**:
  - **Reset Day**: Clears ratings for the selected day.
  - **Reset Everything**: Prominently located in the toolbar and Options modal to clear all green/red colors across all 34 groups and days.
- **Modes**:
  - **Mountain View**: Multi-column vertical grid view matching the GregMat layout.
  - **Flashcards View**: Interactive 3D flip card testing mode.
- **Persistent Relational Database**: Dockerized PostgreSQL (with local SQLite zero-config fallback), storing your study history, reviews, bookmarks, and day settings.

---

## 📂 Monorepo Architecture

```text
vocab_mountain_app/
├── apps/
│   ├── web/                     # Frontend SPA
│   │   ├── src/
│   │   │   ├── app.js           # Core state & UI controller
│   │   │   ├── keyboard.js      # Global hotkey engine (G, R, W, D, S, B, Arrows)
│   │   │   ├── audio.js         # Pronunciation audio engine
│   │   │   ├── api.js           # REST API client
│   │   │   ├── styles/main.css  # GregMat theme & typography
│   │   │   └── index.html       # HTML entry
│   │   └── package.json
│   └── server/                  # API backend & static file server
│       ├── src/
│       │   ├── index.js         # HTTP server entry
│       │   ├── db.js            # Dual-engine DB (Postgres / SQLite)
│       │   ├── routes.js        # REST API endpoints
│       │   ├── seed.js          # Ingests mountain.json
│       │   └── test_api.js      # Automated integration test suite
│       └── package.json
├── packages/
│   └── shared/                  # Shared TypeScript interfaces & types
│       └── src/types.ts
├── docker/
│   ├── postgres/init.sql        # Database DDL & indexes
│   └── Dockerfile               # Node 22 Alpine container
├── data/
│   ├── mountain.json            # 34 groups, 1020 words dataset
│   └── vocab_mountain.db        # Persistent SQLite database
├── docker-compose.yml           # PostgreSQL container + App container
├── pnpm-workspace.yaml
└── package.json
```

---

## 🚀 Quickstart

### Option 1: Docker Compose (Full Stack with Dockerized DB)

Run with a single command:
```bash
docker compose up --build
```
- **Database**: PostgreSQL 16 Alpine running on port `5432` with named volume `pgdata`.
- **Web & API**: Running on `http://localhost:4000`.

### Option 2: Local Development (Instant Launch)

```bash
cd vocab_mountain_app
node apps/server/src/index.js
```
Open **[http://localhost:4000](http://localhost:4000)** in your browser!

### Run Integration Tests

```bash
node apps/server/src/test_api.js
```

---

## 💾 Exporting & Importing Data Across Laptops

You can export all your review progress, custom word notes, and settings to a portable JSON file (`vocab_mountain_backup.json`) to transfer your data to any laptop or create backups:

### Method 1: Command Line (One-liner)

**On your current laptop:**
```bash
./export_data.sh
# or from inside vocab_mountain_app:
npm run db:export
```
This generates `vocab_mountain_backup.json` containing all 72+ notes, 340+ reviews, and current day settings.

**On the new laptop:**
1. Clone the repo (or copy `vocab_mountain_backup.json` into the repo root).
2. Run:
```bash
./import_data.sh
# or from inside vocab_mountain_app:
npm run db:import
```
The script automatically detects the active database (PostgreSQL or SQLite), restores all reviews, notes, and settings, and mirrors them to both engines for zero-friction portability.

### Method 2: Web UI (1-Click)
1. In the top bar, click the **Options** gear (`⚙️`).
2. Under **Backup & Device Transfer**:
   - Click **📥 Export Backup (JSON)** to download your backup.
   - Click **📤 Import Backup (JSON)** to upload and restore on any laptop.

---

## ⌨️ Keyboard Shortcut Cheatsheet

| Key | Action | Color / Behavior |
| :---: | :--- | :--- |
| **`G`** | I knew this | Marks word pastel **Green**, saves to DB, advances down |
| **`R`** | I forgot this | Marks word pastel **Red**, saves to DB, advances down |
| **`W`** | Reset | Clears word rating & color |
| **`D`** | Definition | Opens full details modal with definitions & synonyms |
| **`S`** | Speak | Plays AWS Polly MP3 pronunciation |
| **`B`** | Bookmark | Toggles bookmark star on word pill |
| **`↑` / `↓`** | Up / Down | Moves selection within group column |
| **`←` / `→`** | Left / Right | Moves selection between group columns |
| **`Esc`** | Close | Dismisses any open modal |

