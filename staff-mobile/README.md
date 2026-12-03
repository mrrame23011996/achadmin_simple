# Atharva Staff Mobile App

Android-first Expo / React Native app for hospital staff. This project lives alongside the Owner Web App and uses its existing Supabase Auth identities and `staff_profiles`.

## Run on Android

Requirements: Node.js 20.9+, npm, and Expo Go or Android Studio.

```sh
cd staff-mobile
npm install
cp .env.example .env
# Set EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_ANON_KEY
npm start
```

Scan the Expo QR code with Expo Go, or press `a` to launch an Android emulator.

## Login and approval

- Staff sign in with the same owner-created username and password as the web system.
- Usernames are mapped to the existing `username@staff.achadmin.invalid` Supabase Auth email convention used by the Owner Web App.
- The app reads the signed-in user's own `staff_profiles` row.
- Inactive accounts are blocked.
- Mobile access remains blocked until the owner grants one-time approval in Owner Web App → User Management.
- Approval is stored on the existing staff profile and records approver + timestamp.
- Sessions are stored using Expo SecureStore.

## Important rollout sequence

1. Apply the migration in `supabase/migrations` to add the approval columns.
2. Deploy the updated `manage-staff-access` Supabase Edge Function.
3. Deploy the Owner Web App update containing the mobile approval controls.
4. Configure the Expo public Supabase URL and anon key.
5. Install and test the Android build using a test staff account.

The current attendance and request screens are still non-writing placeholders. No attendance punches or requests are submitted until the required server-side staff-self policies and validation are implemented and tested.
