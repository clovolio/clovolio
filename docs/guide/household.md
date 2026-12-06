# Household and privacy

## Viewers

Owners can invite others from **Household**: a spouse, a parent, an accountant. With email set up
on the server, the invite is emailed; otherwise you get a one-time link to share. Links work once
and expire after 24 hours.

A **viewer** sees goals, the timeline and totals, and cannot change anything. Under **What viewers
see** you choose:

- **Show amounts and totals**: when off, viewers see only percentages and statuses. The server
  removes the amounts before anything is sent, so they cannot be found in the browser either.
- **Show my mistake notes and lessons**: off by default.
- **Alert them when a floor breaks**: an email or push message after a check-in that breaks a
  floor, without amounts.

Owners can also make someone an owner, or remove them.

## Reminders

In **Settings → Reminders** (owners): the monthly check-in reminder on the 1st, a weekly goal
reminder on Sunday evening, and the cooling-off reminder. They go by email when the server has
email set up, and by push to devices where you turned on notifications.

## Two-step login

In **Settings → Two-step login**, scan the QR code with an authenticator app (Aegis, 2FAS, Google
Authenticator…) and enter the code it shows. You get 8 recovery codes, shown once: save them.
After that, logging in asks for a code. Each recovery code works once. Turning two-step login on
or off logs out your other devices.

Lost both your phone and the codes? The server admin can run `clovolio reset-totp <email>`.

## Backups

**Settings → Backup and restore** downloads everything in one file, protected by a passphrase by
default. **Restore** checks a file first and shows, per table, what is new, what would be updated
and what is already there, before you choose to merge or replace. **Spreadsheet** downloads an
`.xlsx` copy for looking at your numbers elsewhere (it cannot be restored).

## AI monthly summary

If the server has an AI key, owners can turn on a short monthly summary in Settings. Settings
shows exactly what would be sent: totals by class and goal states, with no platform, holding or
goal names. Your notes are sent only if you turn on that separate switch.
