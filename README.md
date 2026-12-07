# DBForge

DBForge is a lightweight, self-hosted-style PostgreSQL database management and custom SQL-to-REST API platform built with Next.js (App Router), TypeScript, Tailwind CSS, Drizzle ORM, and Neon PostgreSQL.

## Architecture Overview

- **Frontend**: Next.js 16 App Router, React 19, TypeScript, Tailwind CSS v4, Lucide Icons, dark developer-first dashboard.
- **Backend**: Next.js Route Handlers (`nodejs` runtime for PostgreSQL & crypto operations) + Next.js `proxy.ts` for route protection.
- **Internal Metadata Database**: Neon PostgreSQL via `@neondatabase/serverless` + Drizzle ORM (`users`, `projects`, `database_connections`, `api_definitions`, `api_keys`, `api_execution_logs`, `query_history`, `activity_logs`).
- **Security**:
  - `scrypt` password hashing with per-user salts and constant-time comparison (`node:crypto`).
  - Stateless HS256 JWT sessions (`jose`) stored in HTTP-only, `SameSite=Lax` cookies (`Secure` in production).
  - AES-256-GCM encryption (`ENCRYPTION_KEY`) for stored database connection credentials.
  - SHA-256 hashed API keys.

## Local Setup

1. Copy `.env.example` to `.env.local` and fill in your credentials:
   ```bash
   cp .env.example .env.local
   ```
   - `DATABASE_URL`: Your Neon PostgreSQL connection string (`?sslmode=require`)
   - `AUTH_SECRET`: `openssl rand -base64 32`
   - `ENCRYPTION_KEY`: `openssl rand -hex 32`
   - `APP_URL`: `http://localhost:3000`

2. Push the Drizzle schema to Neon PostgreSQL:
   ```bash
   npx drizzle-kit push
   ```
   Or apply the generated SQL migration in `drizzle/`.

3. Start the development server:
   ```bash
   npm run dev
   ```

## Vercel Deployment

1. Create a Neon PostgreSQL database and copy the pooled connection string.
2. Push this repository to GitHub and import it in Vercel.
3. Configure environment variables in Vercel (`DATABASE_URL`, `AUTH_SECRET`, `ENCRYPTION_KEY`, `APP_URL`).
4. Run `npx drizzle-kit push` against your production `DATABASE_URL`.
5. Deploy.
