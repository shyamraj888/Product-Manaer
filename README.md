# Protech — Full-Stack Next.js + MongoDB Atlas Inventory

Next.js 14 (App Router) + TypeScript + Tailwind CSS + Prisma + **MongoDB Atlas** + Auth (`bcrypt` + signed `HttpOnly` cookie).

## Quick Start

1. Put your MongoDB Atlas connection string inside `.env`:
```env
DATABASE_URL="mongodb+srv://<USER>:<PASS>@<CLUSTER>.mongodb.net/protech?retryWrites=true&w=majority"
SESSION_SECRET="your-long-random-secret"
```
2. Install, generate Prisma client, push schema, and seed sample data:
```bash
cd protech-nextjs
npm install
npm run db:setup
npm run dev
```

Open `http://localhost:3000` and sign in with:
- **Email:** `admin@protech.in`
- **Password:** `admin123`

## Deploy on Vercel
1. Push `protech-nextjs` to GitHub.
2. Import into Vercel and add Environment Variables:
   - `DATABASE_URL` (your MongoDB Atlas URI — allow `0.0.0.0/0` in Atlas Network Access)
   - `SESSION_SECRET` (long random string)
3. Deploy — `npm run build` automatically runs `prisma generate && next build`.
