# SnapHire — Frontend

The React single-page app for SnapHire: the public job marketplace, the candidate workspace
(applications, saved jobs, resumes, AI career assistant, proctored assessments, interviews) and the
recruiter workspace (job postings, applicant review with ATS scores, interviews, assessment builder
and live proctoring monitor).

## Tech stack

- React 19, React Router 7, TypeScript, Vite
- Zustand for client state (session and saved jobs, persisted to `localStorage`)
- Axios API client with access-token refresh; Socket.IO for real-time notifications
- Recharts for dashboard charts, lucide-react for icons
- Vitest + Testing Library for tests, oxlint for linting

## Getting started

```bash
cp .env.example .env   # set VITE_API_BASE_URL to your gateway
npm ci
npm run dev
```

The app talks to the SnapHire API gateway at `VITE_API_BASE_URL`
(default `http://localhost:8080/api/v1`). Socket.IO connects to the same host. The variable is read
when Vite starts, so restart the dev server (or rebuild) after changing it.

## Scripts

| Command           | What it does                                  |
| ----------------- | --------------------------------------------- |
| `npm run dev`     | Start the Vite dev server with hot reload     |
| `npm run build`   | Type-check and build the production bundle    |
| `npm run preview` | Serve the production build locally            |
| `npm run lint`    | Lint the source with oxlint                   |
| `npm test`        | Run the Vitest suite once                     |

## Project structure

```
src/
  api/          Typed clients for each backend service (jobs, applications, interviews, …)
  components/   Shared UI: layout shell, job cards, notifications, dialogs
  contexts/     Toast and popup notifications
  hooks/        useConfirm, useJobSocket, useWebcam
  layouts/      Public, auth, candidate, recruiter and admin shells
  pages/        Route screens, grouped by area
  store/        Session and saved-jobs stores
  utils/        Display formatting and scoring helpers
  index.css     Design tokens (light and dark themes) and component styles
```

## Notes

- **Saved jobs** are kept in the browser, per signed-in candidate, until the backend offers a
  saved-jobs API.
- **Password reset** screens call `/auth/forgot-password`, `/auth/verify-otp` and
  `/auth/reset-password`. auth-service does not implement these yet, so the UI tells the user that
  reset is unavailable instead of pretending it worked.
- Pages that are not built yet (talent search, messaging, analytics, billing, admin tools) show a
  "Coming soon" screen and are marked **Soon** in the sidebar.
