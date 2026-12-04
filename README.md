# UPSC Exam Quiz (`UPSC_Exam_Quiz`)

A mobile-first, AI-powered UPSC Prelims MCQ practice web app. Upload any **Questions PDF** and matching **Solutions & Explanations PDF** directly in the browser, let an open-source LLM (`openai/gpt-oss-20b` on Groq) automatically classify every question into UPSC subjects (or create new sections like **History** / **Geography**), filter quizzes by **Topic → PDF Source**, and deploy cleanly to **Vercel**.

---

## Features

- **In-Browser PDF Import (`pdf.js`):**
  - Upload a **Questions PDF** and its **Solutions & Explanations PDF** (supports 2-column bilingual Vision IAS / UPSC test booklets, automatically skipping cover & Hindi pages).
  - Deduplicates questions and stores imported banks in `localStorage`.
  - Delete individual PDFs anytime (`✕` button in **Import PDFs** modal or on the **Topic → PDF Sources** page) or **Clear All Imported**.
- **AI Subject Classification & Dynamic Sections (`/api/classify`):**
  - Uses Groq's free-tier `openai/gpt-oss-20b` model to classify questions into the 10 built-in UPSC sections (`Polity`, `IR`, `Economy`, `Security`, `Environment`, `Social`, `Sci & Tech`, `Culture`, `Ethics`, `Schemes`).
  - Automatically creates new sections (e.g., `History`, `Geography`, `CSAT`) when questions don't fit existing categories.
  - Built-in `429` rate-limit wait-and-retry so 100-question PDFs complete in one go, plus automatic local keyword fallback if offline.
- **Topic → PDF Source Selection:**
  - Clicking any topic opens its **PDF Sources** page so you can practice from a single PDF or combine multiple PDFs.
- **Quiz Runner with Question Palette:**
  - Collapsible numbered **Question Palette** (`1`–`N`) with status indicators for Correct, Wrong, Skipped, and Flagged.
  - `← Prev`, `Skip`, `Next →` / `Finish Quiz` (with unanswered-question confirmation guard), `Flag`, and `☆ Save` (Bookmark).
- **Mistakes Bank & Bookmarks:**
  - Wrong answers are automatically added to **Mistakes Bank** (and removed once answered correctly).
  - Bookmarked questions are saved to **Bookmarked** for quick revision drills.
- **AI Recall Search (`/api/search`):**
  - Press `/` or click **AI Search** and type whatever you vaguely remember (no exact keywords required)—the AI searches across all built-in and imported questions and explains why each result matches.
- **Attempt History & Subject Accuracy (`Stats`):**
  - Tracks quizzes taken, overall accuracy, per-subject accuracy bars, and recent attempts.
- **100% Mobile-Responsive:**
  - Tested down to `320px` and `375px` viewports with `44px+` touch targets, `16px` inputs (no iOS zoom), bottom-sheet modals, and zero horizontal overflow.

---

## Project Structure

```text
.
├── index.html          # Complete single-page frontend (UI, PDF.js parser, quiz engine)
├── api/
│   ├── classify.js     # Vercel Serverless Function: AI subject classification (Groq)
│   └── search.js       # Vercel Serverless Function: AI semantic recall search (Groq)
├── dev-server.js       # Local Node.js dev server (serves index.html + /api/* routes)
├── vercel.json         # Vercel routing config (/ -> /index.html)
├── .vercelignore       # Excludes local dev-server.js, .env, and sample PDFs from Vercel
├── .env.example        # Environment variable template
├── .gitignore          # Ensures .env and node_modules are never committed
└── package.json        # Project metadata & scripts
```

---

## Local Setup & Running

### 1. Prerequisites
- **Node.js 18+** (uses built-in `fetch` and `AbortSignal.timeout`)
- A free **Groq API Key** from [console.groq.com/keys](https://console.groq.com/keys)

### 2. Configure Environment Variables
Copy `.env.example` to `.env` and add your Groq API key:
```bash
cp .env.example .env
```
Edit `.env`:
```env
GROQ_API_KEY=gsk_your_actual_key_here
GROQ_MODEL=openai/gpt-oss-20b
```

### 3. Start the Local Server
```bash
npm start
```
Open **[http://127.0.0.1:8765/](http://127.0.0.1:8765/)** in your browser.

---

## How to Use

1. **Import a Test PDF:**
   - Click **Import PDFs** in the top bar.
   - Select **1. Questions PDF** and **2. Solutions & Explanations PDF**.
   - *(Optional)* Enter a custom **PDF / Test Name** (defaults to the Questions PDF filename).
   - Click **Parse & Add Questions** and wait for parsing + AI classification to finish.
2. **Start a Quiz:**
   - Click any topic card (e.g., **Polity**, **All Topics**, or a newly created section like **History**).
   - Check/uncheck which **PDF Sources** you want to include, set the number of questions, and click **Start Quiz**.
3. **Keyboard Shortcuts (Desktop):**
   - `/` — Open **AI Search**
   - `1`–`4` — Select options A–D
   - `←` / `→` — Previous / Next question
   - `Enter` — Advance after answering
   - `Escape` — Close any open modal

---

## Deploying to Vercel (Free)

1. Push this repository to GitHub (`.gitignore` already keeps `.env` private).
2. Go to [vercel.com](https://vercel.com) → **Add New… → Project** and import your GitHub repository.
3. Leave **Framework Preset** as **Other** (no build command needed).
4. Under **Environment Variables**, add:
   - `GROQ_API_KEY` = your Groq API key
   - `GROQ_MODEL` = `openai/gpt-oss-20b`
5. Click **Deploy**. Your app will be live at `https://your-project.vercel.app`.

*(Alternatively, run `npx vercel login` and `npx vercel --prod` from the project directory, then add the environment variables in Vercel Project Settings.)*

---

## Optional: Cross-Device Cloud Sync (Supabase Free Tier)

Currently, imported PDFs, bookmarks, mistakes, and stats are stored in your browser's `localStorage` (`~5 MB`, holds ~30–40 full 100-question PDFs). To sync across devices:

1. Create a free project at [supabase.com](https://supabase.com) (`500 MB` free Postgres — holds ~3,000+ full 100-question PDFs).
2. Run in **SQL Editor**:
   ```sql
   create table quiz_banks (
     id text primary key,
     mcqs jsonb not null default '[]',
     dynamic_tags jsonb not null default '{}',
     updated_at timestamptz default now()
   );
   ```
3. Add `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` to Vercel **Environment Variables** and wire up an `/api/sync.js` endpoint.
