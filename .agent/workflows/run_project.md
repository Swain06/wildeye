---
description: how to run the WildEye project (backend + frontend)
---

## Backend (Terminal 1)

1. Change into the backend directory and activate the virtual environment
```bash
cd /home/swain/wildeye/backend
source /home/swain/Downloads/wildeye/.venv/bin/activate
```

// turbo
2. Start the FastAPI server
```bash
uvicorn main:app --reload
```
Runs at http://localhost:8000 — API docs at http://localhost:8000/docs

---

## Frontend (Terminal 2)

// turbo
3. Start the Vite dev server
```bash
cd /home/swain/wildeye/frontend && npm run dev
```
Runs at http://localhost:5173

---

## Key Rules

- Always run `uvicorn main:app` (NOT `uvicorn backend.main:app`) from inside `backend/`
- Always activate the venv from `/home/swain/Downloads/wildeye/.venv` before starting the backend
