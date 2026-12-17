# Coding Standards

## Java / Spring Boot
- Use Java 21 features where applicable.
- Follow standard Spring Boot conventions.
- Package structure: `config`, `controller`, `dto`, `entity`, `repository`, `service`, `exception`, `security`.
- Avoid logic in controllers; delegate to services.
- Use Lombok for boilerplate reduction appropriately.

## Node.js / TypeScript
- Use strict mode in `tsconfig.json`.
- Organize by features or standard layered architecture (controllers, services, routes, models).
- Use `Zod` or similar for validation.

## Frontend (React)
- Use functional components and Hooks.
- Organize features under `src/features/`.
- Maintain strict typing with TypeScript.

## General
- Write meaningful tests.
- Keep shared code minimal (see `shared/contracts/`).
