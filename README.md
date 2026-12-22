# LeetCode Review Coach

A Chrome extension that schedules spaced repetition reviews for the problems you submit on LeetCode.

This is an unofficial project. It is not affiliated with, endorsed by or sponsored by LeetCode.

## What it does

- Records the verdict of each submission (not "Run code"), with attempts and recent history.
- After an accepted solve, asks "How did it go?" (Again, Hard, Good, Easy) with an optional reason for struggle. Unrated solves are scheduled as Good.
- Shows what is due today, and the number due on the toolbar icon.
- Lets you search, delete and export (JSON) your problems.

## Screenshots

Shown with sample data.

![Due today tab listing problems to review, each with Again, Hard, Good and Easy buttons](docs/screenshot-1-due-today.jpg)

![Needs rating tab asking how recent accepted solves went](docs/screenshot-2-rate.jpg)

![All problems tab in dark theme, with search and delete](docs/screenshot-3-all-problems.jpg)

## Install

1. Clone or download this repository.
2. Open `chrome://extensions` and turn on Developer mode.
3. Choose "Load unpacked" and select the repository folder.
4. Reload any LeetCode tabs that were already open.

Requires Chrome 111 or later.

## Permissions

- `storage`: keep your problems and review schedule in your browser.
- `alarms`: refresh the due count every 30 minutes.
- Access to `https://leetcode.com/*`: read submission results and problem details. The whole site is matched because LeetCode navigates without page loads, so a script limited to problem pages would be missing when you arrive from elsewhere on the site.

## Privacy

Everything stays on your device. The extension makes no network requests of its own. See [PRIVACY.md](PRIVACY.md).

## Tests

Node 20 or later, no dependencies: `node --test`

## Limitations

- It depends on undocumented LeetCode responses. If LeetCode changes them, capture stops working.
- Only leetcode.com in this browser; no history import and no sync.
- Title, difficulty and topics are best effort.
- Solve time is approximate: from first seeing the problem open to acceptance, omitted after 6 hours.
- One scheduled review per problem per day.

## History

This repository used to be a CodeChef submission notifier. It remains in git history (v1 was commit `ae5aede`).
