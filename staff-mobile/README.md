# Atharva Staff Mobile App

Android-first Expo / React Native app for hospital staff. The project is kept alongside the Owner Web App in this repository; both are intended to use the existing Supabase project and existing staff identities.

## Run on Android

Requirements: Node.js 20.9+, npm, and Android Studio (or Expo Go on an Android phone for an early preview).

```sh
cd staff-mobile
npm install
cp .env.example .env
npm start
```

Scan the Expo QR code with Expo Go, or press `a` in the Expo terminal to launch an Android emulator.

## Current foundation

- Four simple destinations: Home, Attendance, My Requests, Profile.
- Atharva's navy / teal palette and a normal/night appearance switch.
- Entry points for attendance, leave, overtime, problem reporting and supply requests.
- No production data writes are performed by this visual foundation.

## Integration requirements before enabling staff workflows

1. Reuse the existing Supabase project and existing staff / employee records; do not create duplicate staff accounts.
2. Inspect the Owner Web App's username-to-auth identity mapping and existing roles before implementing mobile sign-in.
3. Enforce the one-time mobile approval against the existing staff account, checked server-side on every session and protected by RLS / trusted database logic. Do not rely on a client-side flag.
4. Reuse existing shifts, attendance, leave, escalation and supply-request tables / RPCs where their semantics fit. Add migrations only after schema and policy audit.
5. Staff must only read their own profile, attendance and requests; owners / authorised managers retain their existing review permissions.
6. Attendance method, location rules, biometric device authentication and approval chain must be confirmed before recording real attendance.

The Android app is the first delivery target. The React Native foundation is shared with iOS so iPhone support can follow without a second codebase.
