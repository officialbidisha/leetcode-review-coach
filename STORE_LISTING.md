# Chrome Web Store listing

## Name

LeetCode Review Coach

## Summary

Spaced repetition for the problems you submit on LeetCode. Stored only in your browser. Unofficial.

## Description

Solving a problem once is not the same as remembering it. LeetCode Review Coach notes each problem you submit, asks how an accepted solve went, and reminds you when to try it again.

- Automatic capture of submission verdicts ("Run code" is ignored)
- Again, Hard, Good or Easy rating, with an optional reason you struggled
- Due today list and toolbar count
- Search, delete and JSON export
- Light and dark themes, keyboard accessible
- No account and no network requests; your data stays on your device

Unofficial. Not affiliated with, endorsed by or sponsored by LeetCode.

## Single purpose

Schedule reviews of the LeetCode problems the user has submitted.

## Permission justifications

- storage: saves the user's problems, ratings and review dates locally.
- alarms: refreshes the toolbar count of due reviews.
- Host access (https://leetcode.com/*, content scripts): observes submission results and problem details on LeetCode. The whole site is needed because LeetCode is a single-page app, and users often reach a problem without loading a new page.

## Data use disclosure

The extension handles website content (problem details and submission verdicts) locally. It does not transmit, sell or share data.
