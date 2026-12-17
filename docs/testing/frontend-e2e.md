# Frontend Real-Time E2E Integration

Date: 2026-08-27

## Overview
To complete the Phase 13 full-system integration, the React frontend (`/frontend`) integrates with the backend's Notification Service via WebSockets (Socket.IO).

## Implementation
1. **`notificationService.ts`**: A singleton class managing the Socket.IO client.
    - Connects to `http://localhost:8080/ws/notifications/socket.io`.
    - Handles automatic reconnection with exponential backoff.
    - Manages JWT authentication through the `auth.token` handshake parameter.
2. **`NotificationContext.tsx`**: A React Context Provider (`NotificationProvider`).
    - Wraps the root of the React DOM.
    - Exposes an array of `notifications` and an `unreadCount` to the rest of the application via the `useNotifications` hook.
3. **API Routing**: 
    - Frontend ONLY communicates through `http://localhost:8080` (API Gateway). No direct calls to internal microservices are permitted.

## Testing
- Automated testing of WebSocket flows is executed at the backend level.
- Frontend testing requires a manual smoke test or a headless browser automation (Playwright/Cypress - deferred).

## Smoke Test Steps
1. Log in as a Candidate.
2. The UI will automatically establish the Socket.IO connection.
3. Use a Recruiter account (in an incognito window) to change an application status.
4. The Candidate UI will receive the notification instantly via the Socket, increasing the `unreadCount` badge without a page refresh.
