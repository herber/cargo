<h1><picture><source media="(prefers-color-scheme: dark)" srcset="brand/logo-white.svg"><img src="brand/logo.svg" alt="Cargo" height="72"></picture></h1>

A browser with almost no UI. Keyboard first, only the features you use, and a chat that branches into threads.

```bash
npm install
npm start          # build and open
npm run dev        # rebuild and reload while you work
npm test           # unit tests, then the real app against a local website
npm run bench      # speed of the core logic
npm run bench:app  # start time, memory and idle CPU of the running app
npm run engine     # move to the newest browser engine, if all tests pass on it
npm run icons      # make every icon again from brand/
npm run test:cloud # accounts and sync, against Supabase on this computer
npm run test:passkey # a whole passkey sign-in, with a pretend phone (needs Rust)
npm run bridge     # build the programs that connect Claude and listen for your phone (needs Rust)
npm run build:mac  # or build:win32, build:all
```

Cargo is for people who live on the keyboard and want to see the page, not the browser. It is young: there is no signed release yet, it does not update itself, it has no password manager or protected video, and it has only been tested on macOS. [What Cargo needs](NEEDS.md) keeps the list.

Tap `alt` for the menu. All shortcuts are listed on the About page (`⌘⇧A`).

The first start walks you through setup: bookmarks and history from another browser, the look, chat and the default browser. Open it again in Settings (`⌘,`). Passwords are not imported. Cargo can only be the default browser once it is built as an app.

### Make it yours

### Almost no UI

Your tabs are not on screen. `⌘\` shows and hides them, on top or in a sidebar. Tabs on top also appear while you point at the top edge of the window. The toolbar only has what warns you, tells you where you are, or cannot be reached another way. `⌘S` hides that too, except “Not secure”, the incognito sign and the sign that Claude is using Cargo.

When you do something with the pointer that a key can do, a small card names the key. It stops after three times, or once you use the key. Hold `⌘` for a second to see the most useful ones. Settings → Shortcuts turns this off, and Settings → Look brings every button back.

Settings has a color for each profile, a compact toolbar, which buttons show, a picture for new tabs, and your own CSS. Every shortcut can be changed. Your CSS never applies to Settings itself, so a mistake is easy to undo.

### Small touches

Point at a tab for a picture of it, or at a link to see where it leads. Double-click a tab to rename it. While you close tabs with the pointer, the next close button stays under it. A playing video pops out when you switch tabs, and two fingers sideways go back and forward (macOS). Settings → Tabs turns the bigger ones off.

### Account

Optional, and only there once you [set up a backend](supabase/README.md) on Supabase. It has its own users and tables, so it can share a project with other apps. You get a recovery code instead of emails. It keeps bookmarks, settings and skills the same on all your computers, and history and open tabs if you turn them on. API keys, cookies, chats, your own CSS and incognito windows stay on the computer. What is synced is not end-to-end encrypted, so whoever runs the backend could read it.

### Next to Chrome

| | Cargo | Chrome for Testing 159 |
| --- | --- | --- |
| From starting it to a loaded page | 382 ms | **298 ms** |
| Memory with ten loaded tabs | **370 MB** | 555 MB |
| Processor while idle | 0.3% | 0.4% |

Empty profiles, small local pages, middle of nine starts, one Apple M5 on macOS 27.4. Real websites need far more memory in both. Measure it yourself with `node bench/rivals.js <path to a browser>`.

### Privacy

Cargo blocks trackers with [EasyPrivacy](https://easylist.to), and ads with EasyList if you want, by the address of the server. It also takes tracking tags out of links and sends Global Privacy Control. You can turn on encrypted websites only, encrypted address lookups, blocking cookies of other websites, and clearing data when Cargo closes. The shield in the toolbar shows what was stopped and turns blocking off for one website.

Chromium lets either the browser or its extensions watch the network. While an extension such as an ad blocker does, Cargo leaves it to that extension and says so in Settings.

### Developer tools

| | |
| --- | --- |
| Inspector, pick an element | `⌘⌥I`, `⌘⌥C` |
| Console, debugger, network | `⌘⌥K`, `⌘⌥Z`, `⌘⌥E` |
| Device mode | `⌘⌥M` |
| Picture of the full page | `⌘⌥S` |
| Source | `⌘⌥U` |

The Develop menu also has rulers, a measuring tool, outlines, a color picker, and simulated color blindness, themes and slow networks. JSON opens as a tree. In Settings you can dock the inspector, trust your own certificates on localhost, and run an extension from the folder you write it in.

### Engine and security updates

Settings → General shows which Chromium Cargo runs on. Once a week Cargo asks the npm registry whether that Electron is still current, and tells you if not. Builds cannot be used to run other Node.js code, and only start from an unchanged `app.asar`.

`.github/workflows` has the pipeline. `test.yml` runs all tests on macOS and Linux and looks for known holes in dependencies, also every Monday. `engine.yml` looks for a new engine every day and opens a pull request if the tests pass on it. `release.yml` turns a tag such as `v0.2.0` into a draft release with attested builds. The builds are not signed yet, which needs an Apple Developer certificate. For the pull requests, allow GitHub Actions to create them in the settings of the repository.

### Chat

Chat talks to Claude (`claude-opus-5-6`) and is billed to your own Claude Console account.

```bash
ant auth login   # or set ANTHROPIC_API_KEY, ant CLI: https://platform.claude.com/docs/en/cli-sdks-libraries/cli/quickstart
```

You can also paste an API key in Settings, where it is stored encrypted by your system. OpenAI, Gemini, OpenRouter, Groq, Mistral, Ollama and any other service that speaks the OpenAI format work too, each with its own key. Web search is only available with Claude. The text of the current page is sent along with your message unless you remove it. Chats are saved on your computer, never from incognito windows.

In Settings → Chat you can write who you are, what you do and what matters to you. That and your to-dos (`⌘⇧O`) are sent with the first message of a chat, and again when they change. You see both above the message field and can remove them there, or turn them off in Settings. They are not synced.

### Extensions

Open an extension in the Chrome Web Store or in Firefox Add-ons and choose **Add to Cargo** in the toolbar, or paste its address in Extensions (`⌘⇧X`). Cargo checks the signature or checksum, tells you what the extension can do, and asks first. Updates are looked for once a day.

Firefox extensions are translated while they are installed. Not everything works: Cargo has no `sidebarAction`, `commands` or container tabs, and extensions cannot tell which tab a blocked request came from, so their per-page counters stay at zero. Themes are not supported.

### Claude, Codex and others in the browser

Open Settings → AI apps, press **Connect** next to Claude Code, Codex, OpenCode or DeepSeek Harness, and turn on **Let AI apps use Cargo**. For any other app that speaks MCP, it shows the program to start. They can then read and use your tabs, with your sign-ins, but never incognito windows. The toolbar shows who does, with a Stop button.

They start `bridge/`, a small Rust program, which talks to Cargo over a socket only your user can open. One call can hold many steps, and only what changed on the page is sent back. macOS and Linux only.

### Where things are

- `src/main/extensions/`, `src/main/packages.js`: running extensions, and opening their packages
- `src/main/claude/`, `src/main/reader.js`: the tools Claude has, and how it sees a page
- `src/main/account.js`, `src/view/sync.js`, `src/utils/sync.js`: signing in, when to sync, and what changed where. `supabase/` is the backend
- `src/main/passkey.js`, `src/main/ctap.js`, `src/main/vault.js`, `src/main/phone.js`, `src/passkey.js`, `bridge/nearby.swift`: passkeys, kept on this Mac or from a phone. `tests/phone` plays the phone
- `src/main/privacy.js`, `src/utils/trackers.js`: what is blocked, and what counts as a tracker
- `src/main/develop.js`, `src/main/overlays.js`: the inspector, device mode, and what is drawn on a page
- `src/view/develop/`: the Develop menu and device mode in the interface
- `src/main/engine.js`, `scripts/engine.js`: how current the engine is, and moving to the next one
- `src/view/edge.js`: tabs and toolbar that wait behind the edge of the window
- `src/view/hints.js`: which keys do what you just did with the pointer
- `src/view/touches.js`: tab pictures, link targets, swiping, videos that pop out
- `brand/`, `scripts/icons.js`: the logo, and making every icon from it
- `src/main/import.js`: reading other browsers
- `src/view/webview/`, `src/view/tabs/`: tabs and the websites in them, and the strip or sidebar that shows them
- `src/view/chat/`: chat and its threads
- `src/view/settings/`, `src/view/onboarding.js`, `src/view/custom.js`: settings, setup, and applying your changes
- `src/main/ipc/`: everything the interface may ask the main process
- `src/main/lights.js`: the window's own buttons on macOS
- `src/main`: windows, downloads, permissions, and everything that touches the API key
- `src/view`: the interface, one small `(emitter, state) => {}` module per part
- `src/utils/shortcuts.js`: the one list of shortcuts, used for keys, menus and the About page
- `src/styles/`: one stylesheet per part, joined by `index.css`
- `src/build/`: made by `npm run bundle`, not part of the repository
- `tests/app/`: the app, used like a person would, one file per topic. `tests/cloud/` needs a local Supabase

A folder with an `index.js` is one module in parts: the index runs them in order and hands them one object for what they share. `npm run lint` fails for files over 300 lines, and `npm run format` formats everything.

---

# Daily Log: 26-12-26

- **Fix:** the window's buttons are back on the line of the address after full screen, and after focus mode.
- **New look:** the page fills the window, the address is plain text until you point at it, and settings are lines instead of boxes.
- **New icons:** the logo, the train and the icons are lit from above and have depth.
- **Feat:** chat in a full tab, with `⌘J` or at `chat.cargo`. It is the same conversation as beside the page.
- **Fix:** Google accepts Cargo for signing in again. Cargo says its own name to websites, after Chromium's.
- **Fix:** the icons of websites no longer use the cookies and cache of your first profile.
- **Feat:** connect Claude Code, Codex, OpenCode and DeepSeek Harness with one click in Settings.
- **Feat:** Codex, OpenCode, DeepSeek Harness and other apps that speak MCP can use the browser, not only Claude. The toolbar says who is there.
- **Feat:** answers look the same whichever model writes them: thoughts, lists and to-dos are put in one shape. When a model cannot do something, such as reading images, Cargo says so and offers one from the same provider that can.
- **Feat:** clear words for what goes wrong with a provider: no credit, no such model, too much text, too many requests.
- **Fix:** what you did right before quitting is still there the next time.
- **Feat:** passkeys can stay on this Mac, behind Touch ID. Cargo keeps them itself, encrypted with a key from the keychain; the ones in Apple's Passwords app need a signed app that Apple approved. Settings → Privacy lists them.
- **Feat:** right-click a field for the Mac's own AutoFill, which reads the Passwords app.
- **Feat:** drag the edge of the sidebar to resize it, double-click it to reset.
- **Feat:** Open in Safari, for films and series Cargo has no license to play.
- **Fix:** Google and others show their current pages, because Cargo now says it is Chromium.
- **Fix:** the address opens in its own place, in line with the suggestions.
- **Feat:** chat can know who you are, what you do and what matters to you. Write it in Settings → Chat.
- **Feat:** to-dos inside chat (`⌘⇧O`). Chat sees them and can write new ones, and each leads back to its conversation.
- **Fix:** the buttons under a chat message no longer cover its last line.
- **Fix:** a resting pointer no longer decides what Enter does in the address field.
- **Change:** the sidebar opens and closes with `⌘\` only, no longer when you point at the edge.
- **Change:** large files are split into folders of small ones, and a linter keeps it that way.

# Daily Log: 25-12-26

- **Feat:** passkeys from your phone: scan a code and you are signed in, right in Cargo.
- **Change:** tabs wait behind the edge of the window, and buttons that only repeated a shortcut are gone from the toolbar. Both can be brought back.
- **Feat:** cards that teach the keys, and all of them while you hold `⌘`.
- **New logo:** an engine whose cab is a browser tab, for the app, the menu bar, the tabs and the website.
- **Honest numbers:** Cargo measured beside Chrome, and a list of [what it needs](NEEDS.md).
- **New look:** flat, without shadows, with corners that bend like Apple's.
- **Feat:** a hand over everything you can click, tab pictures, link targets, swiping, videos that pop out, steady tabs while closing.
- **Security:** Electron 45 with Chromium 156, a check for engine updates, hardened builds, and a pipeline.
- **Feat:** setup, a settings page, and import from other browsers.
- **Feat:** developer tools: docked inspector, device mode, rulers, source, JSON.
- **Feat:** your own shortcuts, colors, buttons, new tab picture and CSS.
- **Security:** blocks trackers, cleans links, and can insist on encryption.
- **Feat:** Chrome and Firefox extensions.
- **Feat:** chat with other providers, with your own keys.
- **Feat:** Claude can use the browser, through a Rust bridge.
- **Feat:** Cargo in the macOS menu bar, and symbols in the menus.
- **New look:** pages color their tab and toolbar, tabs on top or in a sidebar, light and dark.
- **Unslopped** with [unslop](https://github.com/heydamir/unslop) by Damir Sokolovsky: neutral greys, the red of the app icon, a drawn train instead of emoji, and threads drawn as a route map.
- **Feat:** threaded chat with page, tab and file context, skills, and web search.
- **Feat:** split view, tab groups, pins, profiles, bookmarks, peek, find, focus mode, downloads, incognito, command bar.
- **Fix:** shortcuts now work while a website has focus.
- **Change:** `⌘⇧T` reopens the last closed tab. The theme switch moved to `⌘⇧L`.
- **Security:** websites have to ask for the camera, microphone, location and notifications.
- **Faster:** other tabs load when you open them, and nothing polls in the background.

# Daily Log: 19-12-25

### `package.json`
- Added dependencies to support **hot-reload**.

### `index.js`
- Integrated hot-reload configuration logic.

### `home.html`
- Updated search input to utilize **Google Search**.

### `keyboard.js`
- **Refactor:** Renamed top-level menu item from "Custom Menu" to "File".
- **Feat:** Added "Open DevTools" trigger.
- **Feat:** Added "Show About Page" trigger.
- **Feat:** Added "Show History Page" trigger.

### `webview.js`
- Updated DevTools configuration to open docked at the **bottom**.

### `titlebar.js`
- **Fix/Refactor:** Commented out logic responsible for showing the custom titlebar.