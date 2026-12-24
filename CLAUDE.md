# Realm of Loner

A single-player fake MMO set in its own world, Caldreth: every other "player" is a simulated bot. It's a personal game for Faizal, played on his **Android** phone. It is not channel content and has nothing to do with the Gaming News vault.

## Layout

- `src/` is the game, plain browser JS with no framework:
  - `data/`: the game data, loaded in the order in `data/files.json`
    - `core.js`: classes, races, abilities, gear rules, reward families, shared items (food, junk, starting gear)
    - `zones/<zone>.js`: one file per zone with everything that lives there (`D.zone(...)`, items, mobs, places, NPCs, quests, dungeons, group-finder activities). Links to other zones sit on the places.
    - `zones/legends.js`: Legends (`D.LEGENDS`), hand-made characters with a questline who then join your groups; art in `art_legends.js` (`ART.legend(key)`)
    - `finalize.js`: derived fields that need the whole world (boss-loot sources)
  - `data.js` (in `src/`, beside `data/`) is only the Node entry point that loads these for sims and tools
  - A new zone = a new `zones/<zone>.js`, added to `files.json`, plus its art pack
  - `engine.js`: combat, DOM-free so it also runs in Node sims
  - `bots.js`: simulated server, chat, catch-up after time away
  - `game.js`: controller for world, quests, loot, group finder, runs and character saves
  - `social.js`: the working chat and guilds (`SOC`): messages with an action (`m.act`: LFG joins, whisper requests, trade, recruiting, guild requests), guild standing and ranks
  - `update.js`: the in-app updater (GitHub releases; the Android side is in MainActivity.kt)
  - `sound.js`, `cutscene.js`, `ui.js`
  - `art.js` (`window.ART`) and `art_story.js` + `art_story2.js` (`ART.story`): all art as SVG strings
  - zone art packs `art_<zone>.js` (one per zone or dungeon, e.g. `art_durotar.js` … `art_dustwallow.js` (Dustwallow Marsh and Onyxia's Lair), `art_moltencore.js`, `art_tidecrown.js`) plus icon packs `art_icons2.js`…`art_icons10.js` (`art_icons3.js` also adds `ART.node` for gathering nodes) and `art_mounts.js`. Each wraps `ART.scene`/`ART.mob`/`ART.icon` and falls through for other keys; each has a render script in `art/<name>/render.js`. A new pack must also be added to the list in `build.py`
  - `data/handbook.js`: the Handbook's lessons. **Every new feature adds its lesson here in the same change** (four steps at the top of the file)
  - `data/professions.js` loads after the zones (it adds trainers to hubs and reads place levels)
- `audio/compose_game.py` composes the music and sound effects; `check.py` runs the loudness, spike and seam checks. Music ships only if listed in `audio/approved.txt`.
- `art/render.js` and `art/story/render.js` render contact sheets with `rsvg-convert`. Look at the sheets before shipping art.
- `sim/*.js` are Node balance and playthrough sims (`node sim/group.js`, `node sim/v17.js` …).
- `docs/plans/2026-09-27-roadmap-design.md` is **the roadmap**. Read it before planning anything.
- `docs/design-mindset.md` is **the design mindset**: the player always knows what they are looking at, UI scales, automatic systems are content-proof, choices are real and proven by sim. Read it before designing any screen, label, number or system.
- `docs/ui-text-style.md` is **how words look inside the game**: label + value, short messages, explanations one tap away (the `ui-text` skill). Read it before writing any on-screen text.
- `docs/lore/canon.md` is **the lore bible**: timeline, characters, what is revealed at which level, and the names the story may use. Read it before writing any quest text, cutscene, Legend or lore page. `node tools/lorekeeper.js` checks all story text against it (spoilers, unknown names, typos, faction slips); `build.py` runs it, and `--selftest` proves each check still fires.
- `app/` is the Flutter WebView wrapper that bundles `assets/game/index.html`.

## Build and ship

```bash
node tools/validate.js   # data check (build.py runs it first and stops on errors)
python3 build.py      # inlines fonts, CSS, JS, audio → dist/index.html and app/assets/game/index.html
                      # the sim gates come from GitHub: CI must have passed on this commit (push, wait ~8 min); --local-gates runs them here
cd app && JAVA_HOME=/opt/homebrew/opt/openjdk@17 flutter build apk --release --target-platform android-arm,android-arm64
```

The release APK (GitHub, the in-app updater, itch.io Android) is ARM only: phones are ARM, and leaving out x86_64 saves about 15 MB. The emulator smoke test needs x86_64 or arm64 to match the AVD, so build it separately with `flutter run` or `flutter build apk --debug` (all ABIs) and never ship that one.

**Version numbers:** the major number goes up only with an expansion: v11 is The Ruinfall Saga, Chapter 1, v12 is Chapter 2, v13 is Chapter 3. Everything between expansions is a minor (vX.Y, a feature update) or a patch (vX.Y.Z, fixes). Never reset or go backwards: the in-app updater and Android's build number need versions to keep rising. Players see the update's name first ("The Ruinfall Saga, Chapter 1: The Ashen Coronation"), the number second.

1. Bump `version:` in `app/pubspec.yaml` for every release, and write its notes **first** in `notes/vX.Y.Z.md` (a beta: `notes/vX.Y.Z-beta.N.md`). `build.py` inlines that file as the in-game "What's new" and stops if it is missing; the GitHub release uses the same file: `gh release create vX.Y.Z --notes-file notes/vX.Y.Z.md`, so the updater and the Discord post read the same text.
2. Copy the APK to `~/Library/Mobile Documents/com~apple~CloudDocs/Azeroth Solo/RealmOfLoner-vX.apk`, remove the previous APK there, and confirm `ubiquitousItemIsUploaded` is true.
3. Faizal installs it from icloud.com → Recents on his phone.
4. Publish the browser version: `tools/publish_web.sh` (puts `dist/index.html` on the `gh-pages` branch, served at https://faizal97.github.io/realm-of-loner/). Every GitHub release also needs the APK attached, or the in-app updater won't see it.
5. Push to itch.io with butler (`~/.local/butler/butler`, already logged in), full releases only: zip `dist/index.html` + `dist/music/` and `butler push <zip> starlighthvn/realm-of-loner:html5 --userversion X.Y.Z`, then `butler push <apk> starlighthvn/realm-of-loner:android --userversion X.Y.Z`. Check with `butler status starlighthvn/realm-of-loner:html5` (and `:android`). Page: https://starlighthvn.itch.io/realm-of-loner
6. Announce on Discord, last (after the GitHub release, web and itch.io are live): `node tools/announce_discord.js vX.Y.Z` posts the notes to #patch-notes and pings the Patch Notes role. A beta: `node tools/announce_discord.js vX.Y.Z-beta.N --beta` posts to #beta-builds (only Beta Testers see it). A normal release links players to itch.io, never GitHub. A beta post gives both ways in: Android (Settings → Beta updates) and the browser `/beta/` page on GitHub Pages, the only GitHub link a post may carry (never the repo, its releases or its issues). `--dry` previews; each tag posts once. The webhook URLs are in `~/.config/realm-of-loner/`, never in the repo.
7. Devlog, decided per release from its changes: Claude recommends one (usually yes for a feature update, an expansion or a change players will want to read about; usually no for a mostly bug-fix patch) and Faizal confirms. When there is one, the itch.io devlog is posted, then posts its link to Discord #patch-notes with **no role mention** (`node tools/announce_discord.js vX.Y.Z --devlog <url>`). Long notes post as several messages with the role pinged only in the first.
8. Pings: a beta post pings Beta Testers at most once a day (the tool skips the ping if one is logged in the last 24 h); a patch release (vX.Y.Z, Z > 0) posts with no Patch Notes ping; a feature update (vX.Y.0) or expansion (vX.0.0) pings once. `--dry` says which and why. Cadence: one feature update a week (ping + devlog), patches only for real bugs, betas as often as needed.
9. **Patches are web-only by default**: a patch (vX.Y.Z, Z > 0) is tagged and pushed, goes to the web (`tools/publish_web.sh`) and itch.io html5, with a Discord post (`node tools/announce_discord.js vX.Y.Z --web-only`), and gets **no GitHub release and no APK**, so the Android updater doesn't prompt a 95 MB download. A serious bug (a crash on login, lost saves, permanent loss) gets a full release including Android. The next feature update's GitHub release carries the APK, and its notes roll up the patches Android skipped. **Betas are unchanged**: every beta, patch betas included, is a GitHub pre-release with its APK, so Android beta testers get it.

**Guides (`guides/*.md`, #231):** one file per guide; `by: official` is the game's own guide for a class (`guides/<class>.md`), any other `by:` is a player's guide shown as theirs. Hand-written, each stamped `written:` and `checked:` with the release it was verified against (the latest release tag, never a beta). Re-check every guide against the game on every minor or major release and after any balance change that touches its class, then raise `checked:`. `tools/publish_web.sh` stops a release while an official guide is checked for an older minor version (a player's guide only shows its out-of-date warning) (`node tools/build_guide.js --check`). Every claim comes from the data or the engine's formulas; a `[[link]]` that doesn't resolve stops the build. Players write and send guides on the site (`#write`, Google sign-in, Firestore `guides_in`); the reviewer approves them on `#review`; `node tools/guide_inbox.js --write` turns approved ones into `guides/` files, whose claims are checked before the pull request (design: `docs/plans/2026-10-12-player-guides-design.md`). `firebase/firestore.rules` holds the reviewer's account id in place of `REVIEWER_UID`; the rules are pasted into the Firebase console by hand and must stay equal to the repo file.

**Release cadence (since v9.9):** people play this now, so batch public releases (about one a week, not several a day); only a real bug fix goes out on its own.
- **Beta:** a test build is a GitHub **pre-release** tagged `vX.Y.Z-beta.N` (`gh release create ... --prerelease --notes-file notes/vX.Y.Z-beta.N.md`), with its APK attached, and pubspec `version: X.Y.Z-beta.N+code`. Publish it to the web with `tools/publish_web.sh --beta` (only the `/beta/` page). Only players with Settings → Beta updates on get it: the app then reads all releases, and in a browser beta is the `/beta/` page (same site, so it shares characters). Not pushed to itch.io; announced with `--beta`.
- **Quick web-only beta** (for fast iteration, when Faizal asks for one): still bump the beta number (bug reports name the build, music files are cached by version) with a short `notes/vX.Y.Z-beta.N.md`; build with `python3 build.py --skip=effects,prof,social,brawl,chat` (no wait for CI; it runs those sims on every push), tag, push the tag, `tools/publish_web.sh --beta`. No GitHub release, no APK, no Discord post. Android beta testers don't get it.
- **Normal release:** a regular release; `tools/publish_web.sh` updates the main page and also `/beta/` (unless `/beta/` holds a newer test build), so beta is never behind. Then itch.io (step 5) and the Discord post (step 6).

**Cutscene video (MP4):** `art/promo/export_cutscene.sh <chapterId> <out.mp4> [endcard.png]` records any cutscene from `dist/` (run `build.py` first) at 1080 px, 30 fps, with its music. It uses `art/promo/record_cutscene.js` (headless Chrome on virtual time, so frames are exact). Port 8777 only; never touch 8765.

Smoke-test on the emulator (AVD `Medium_Phone_API_36.0`). Its software renderer draws ghost and duplicate layers, which are not real bugs.

## Open threads and bugs (GitHub issues)

- Parked work, open questions and balance threads are GitHub issues labelled `thread`: `gh issue list --label thread`. Check them before planning, file anything you park there (with the numbers you have, facts apart from guesses), and close an issue with a comment saying what was decided.
- Bugs (from play-testing, a player report or a sim) are issues labelled `bug`, with steps or the sim that shows it.
- **Labels:** every issue gets one type and one status.
  - Type: `bug` (broken), `improvement` (make something that exists work or read better), `feature` (new for players), `balance` (numbers and tuning).
  - Status: `status: discussion` (still being decided) → `status: ready` (decided, can be built) → `status: in progress` → `status: on dev` (merged to main, waiting for its check on the dev build) → closed (checked on dev, or decided against with a comment). An issue closes once it is checked on `/dev/`, with a comment naming the commit and the beta milestone it ships in; if the beta or live pass finds it broken, it is reopened. A milestone with 0 open issues is ready to ship as its beta.
  - Move the status label as the issue moves; `thread` stays on parked dev work as well.
- **Which beta:** each decided issue goes in a milestone named after its beta (`v10.12.0-beta.1` …); an issue with no milestone is not planned for a beta yet. Work the lowest open beta milestone first and ship that beta when every issue in it is fixed on main (`gh api repos/faizal97/realm-of-loner/milestones --jq '.[] | "\(.title): \(.open_issues) open"'`), then close the milestone. Shipping still waits for Faizal's go.
- The repo is public: nothing private in an issue.

**One session.** One Claude Code session does every part of the work, one after another, and talks to Faizal directly. Each kind of work has a checklist:
- **Deciding (design):** before designing or deciding anything, invoke the design skill (Skill tool): `frontend-design:frontend-design` for anything on screen (layout, labels, feedback, art direction), `superpowers:brainstorming` for systems, balance and features; both when a decision is both. Follow `docs/design-mindset.md`. Record the decision on the issue (and in `docs/plans/` when it is a real design), with the reason. Big calls (new systems, balance direction, anything that changes how the game feels) go to Faizal first, one question at a time with a recommendation.
- **Measuring (balance):** run and extend `sim/*.js` and post the numbers on the issue as tables (seeded runs, how many, the spread, facts apart from guesses, the commit measured). Measure from `~/azeroth-solo-measure`, a worktree detached at main (`git -C ~/azeroth-solo-measure checkout --detach main` before a run; never edited), so unfinished work can't change the numbers. Long sim batches run in a subagent or in the background so only the result comes back.
- **Building:** write `Refs #N` (never `Fixes #N` or `Closes #N`, which close the issue on merge before it is checked) in the commit that fixes an issue; run the fast checks, the sims and the build; when a beta ships, comment on each issue it fixes with the build tag.
- **Checking (QA) only where tests can't see it.** Check an issue on the dev build only when it (1) changes what the screen looks like or how it feels (layout, art, animation, controls), or (2) touches saves, items, money or progression. Works: close it with a comment ("Checked on dev <commit>, ships in <milestone>"). Broken: back to `status: in progress`, with what failed. Every other issue (logic fixes covered by a test that fails on the old code, wording, CI-only work) is closed once main's CI is green, with a comment naming the test and the milestone. Then one short whole-build pass per beta against its notes, and a final pass on live after each release. Check through page text and game state; take a screenshot only when the look itself is under test.
- **Player voice:** draft each beta's and release's notes (`notes/vX.Y.Z[-beta.N].md`, written for players, in the game's own names, in the format of `docs/release-notes-style.md`; the `release-notes` skill). File player feedback Faizal forwards (or itch.io comments) as `bug` or `improvement`/`feature` issues after checking for duplicates, with no player names (the repo is public). Keep the itch.io page current and write devlogs, only for full releases and only when Faizal wants one.
- **Talking to real people:** in anything a player or community member reads or is replying to (their issues and PRs, replies to them, Discord, itch.io devlogs and comments), write as Faizal: first person, his voice, no role labels, no mention of sessions or agents.
- **Git workflow: push straight to main, no pull requests** (one session works alone, so a pull request only adds wait). Main is always releasable: commit on main, one commit per issue (each `Refs #N`), run the fast checks, push; CI checks every push and publishes `/dev/`. Risky or long work that would leave main broken in between may sit on a short local branch or worktree and is merged into main (no pull request) once its checks pass. A hotfix while unreleased work sits on main branches from the last release tag (`hotfix/X.Y.Z`), is tagged there, then merged back to main. Community pull requests still go through CI, then review. Once merged, a local branch and worktree are deleted routinely; unmerged branches stay.
- **Release train:** one public feature update a week, on **Saturday**. Saturday to Wednesday: build, with betas as needed. Thursday: freeze, so no new features join this week's train, only fixes and the final pass. Friday: notes, devlog, banner. Saturday: the release (ping, devlog, Android APK). Whatever is ready and passed ships; anything unfinished waits for the next train, so nothing is rushed and no date slips. Patches for real bugs go out any day (web-only, see step 9). Expansions get about two weeks of betas, and their pre-patch ships one train earlier.
- **Three test stages:**
  1. **Dev build:** every green CI run on main publishes an unversioned build (the commit only, no notes, no post) to `…/realm-of-loner/dev/`, with its own save keys (`azsolo-next.*` or similar) so it can never touch a player's characters. Each task is checked there as soon as it merges, and it is never linked anywhere players look.
  2. **Beta:** one per milestone, once every issue in it is merged and has passed on dev (web and APK, one #beta-builds post, Faizal's go). The beta is checked against its release notes.
  3. **Live:** after each public release, a final pass on the live page, itch.io and the Android update.
- **Pushing to main is routine:** push once the fast checks pass locally (`node tools/validate.js`, `node tools/lorekeeper.js --selftest`, ipcheck, symcheck, `node --test test/*.test.js`); CI checks every push. Main never reaches players by itself: the updater reads releases, and the web and itch.io change only on a release. Tags are versions and come only with a beta or release. Risky work stays on a branch.
- **Faizal's go before anything players get.** Nothing players get (a beta, a full release, itch.io, Discord, a devlog) happens without his yes in this session. Ask him directly, one action at a time; a yes for one thing is never a yes for the next.
- **Never quote Faizal on GitHub.** Commits, pull requests, issues, comments and docs say what changed and why, never what he said or that he approved it: no quotes of his messages and no "(Faizal)" attributions.
- **Save tokens.** Subagents only for wide searches or long sim batches (they return the conclusion, not the file dumps); no polling; read only the part of a file you need.

## Rules that matter

- Saves: one per character under `azsolo.char.<id>` plus the index `azsolo.chars`. Keep old saves loading; migrate, never break them.
- Any race can play any class (house rule). Bots are simulated players driven by the game's rules (bots.js, social.js). Since v9.5 they have real social systems (actionable chat, guilds, friends who remember you), but never an online service. Chat that reads like a request must be a real one (`node sim/chatcheck.js`). The on-device AI chat pack was removed in v9.6.1.
- After 60, progression is horizontal (synced power, collections). Every dungeon and raid ships with a first-entry lore intro.
- The game is never easy by default. All content (quests, elites, dungeons, raids, trials, PvP) rewards playing well and punishes playing badly: undergeared, ignoring abilities or spamming one button loses, and groups fairly often draw weaker teammates who cost even a geared player something. It must feel like an MMO, not button-mashing or auto-battle. Details in `docs/design-mindset.md` §7.
- Sprites use z-index 60–96 inside `.scene`, which is isolated. Layers: `.create` 50 < sheets 55 < dialogs 57 < toasts 59 < cutscenes 60.
