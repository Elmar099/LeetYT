# LeetYT

YouTube stays blocked until you solve **today's LeetCode problem**: either LeetCode's daily problem, or a
random problem at the difficulty you pick (Easy, Medium or Hard). Once you get an accepted submission,
YouTube stays unlocked until the next LeetCode day starts at 00:00 UTC (4 PM Pacific, or 5 PM during daylight saving time).

- Hit **Submit** on leetcode.com like normal. You don't need to click anything else.
- Every Submit pops a cat up in the middle of the screen, then it fades out after 3 seconds: the thumbs-up cat for Accepted, the unimpressed cat for anything else (Wrong Answer, TLE, etc.). **Run** never triggers the cat.
- When the accepted problem is today's problem, YouTube unlocks right away, a victory fanfare plays, and any open lock pages send you back to your video.
- When the next LeetCode day starts, YouTube locks again and open YouTube tabs go back to the lock page.
- **30-minute timer:** the first time you open today's problem on leetcode.com, a 30-minute clock starts. If you haven't solved it by then, a video opens (by default, [this one](https://www.youtube.com/watch?v=KeI05l5M0Wk)). That video is the only YouTube page that works while you're locked; clicking any other video sends you back to the lock page.

## Install / update (Chrome or Edge)

1. Go to `chrome://extensions` (or `edge://extensions`).
2. Turn on **Developer mode** (top right).
3. First time: click **Load unpacked** and pick this folder.
   Updating: click the circular **reload** arrow on the LeetYT card, then refresh any open leetcode.com tabs.
4. In Settings, enter your LeetCode username (only needed for the "Already solved? Check now" button).

## Settings

- **Problem:** LeetCode's daily, or a random free problem at Easy / Medium / Hard. Random mode picks one problem per day, and it has to be solved after it was picked.
- **Give-up video:** turn the 30-minute video on or off, or paste a different YouTube link.
- **Sound:** built-in fanfare, your own audio file (up to 5 MB), or off. Use **Preview** to hear it.
- **Cat:** turn the popup on or off.

## Notes

- Auto-unlock reads the Submit result straight from LeetCode's page. If it ever misses one, click
  **Already solved? Check now** on the lock page. That checks your public recent submissions instead.
- This uses LeetCode's unofficial endpoints (the same ones leetcode.com uses), so a LeetCode update could break it.
- To use it in Incognito, turn on "Allow in Incognito" in the extension's details.

## Credits

- Cat images: the two pictures you supplied, with backgrounds removed (`img/cat-up.png`, `img/cat-down.png`).
