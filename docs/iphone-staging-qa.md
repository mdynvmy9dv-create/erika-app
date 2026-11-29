# iPhone staging checks

Use [Erika staging](https://erika-app-git-dev-erika-2-erika-app.vercel.app)
on the intended iPhone. Sign in as the owner. From Safari's Share menu, add
the preview to the Home Screen, then open that installed copy and sign in if
prompted. Keep production settings separate.

## Notifications

1. In the owner dashboard, open notification settings and enable this device.
2. Accept the iOS permission prompt from the installed app.
3. Verify the device is shown as subscribed. Put the app in the background
   and lock the phone. Use the next permitted staging notification as the
   receive test without changing quiet hours or the monthly budget.
4. Record arrival time, the generic lock screen preview, and where tapping
   the notification opens the app. Disable the device after testing if desired.
   A successful subscription alone does not establish delivery to the device.

## Voice

1. From the installed app, start an Erika call and grant microphone access.
2. Say a short test phrase about the current outfit. Verify the response is
   audible and uses the intended character. End the call and verify that the
   microphone indicator goes away. Test reconnecting with the app foregrounded.
3. Deny microphone permission on a repeat test and verify an understandable
   error with normal texting still available.
4. Check text and voice continuity separately. A successful call does not
   establish durable transcript persistence or playback on a subsequent device.

Owner sign-in and the phone permission prompts require the person holding the
phone. No permanent permission or spending change is necessary for setup.
