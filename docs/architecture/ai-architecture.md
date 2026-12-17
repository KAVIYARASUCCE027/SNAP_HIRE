# AI Service Architecture

The AI Service acts as a boundary service that orchestrates calls to external AI providers (e.g., OpenAI) in an asynchronous, non-blocking manner.

## Key Components

1. **AI Provider Abstraction**:
   - `AIProvider` interface defines all AI capabilities.
   - `MockAIProvider` generates deterministic mock data for local dev/testing without requiring an API key or incurring costs.
   - `OpenAIProvider` implements the real AI logic.
   - `AIProviderFactory` instantiates the correct provider based on `AI_PROVIDER` environment variable.

2. **Event-Driven Workflow**:
   - Controller handles HTTP request, checks for duplicates via Redis (`generateRequestHash`).
   - If not duplicate, persists an `AIJob` (MongoDB `snaphire_ai` DB) in `PENDING` state and publishes an `ai.x.requested` event to RabbitMQ.
   - Immediate HTTP 202 response returns `aiJobId`.
   - Background `aiWorker` consumes the event, sets job to `PROCESSING`, invokes the `AIProvider`.
   - Results are persisted back to `AIJob` (`COMPLETED`/`FAILED`), cached in Redis, and an `ai.x.completed` event is published.

3. **Data Isolation**:
   - AI Service owns only the `snaphire_ai` database.
   - It fetches external data (Resumes, Jobs) via internal API calls to other services (`resume-service`, `job-service`), preserving their respective isolation boundaries and security enforcement.
