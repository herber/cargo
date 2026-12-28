# What Cargo needs

On 25 December 2026 the claim "Cargo is the best browser" went before a jury of 12 Claudes, with a prosecutor, a defense and a judge. They found it guilty, 12 to 0: nobody can download the version it describes, and nobody had compared it with another browser. No juror objected to the idea itself, a browser with almost no UI.

The jury is a way to find weak spots. It is not proof of anything.

## Done since

- [x] **Say whom it is for** (11 jurors). The README now calls Cargo a keyboard-first browser with almost no UI, and lists its limits.
- [x] **Measure it beside a rival** (9 jurors). `node bench/rivals.js` does, and the README has the result, including where Cargo loses.
- [x] **A face of its own.** The icon was a train emoji from an open set.
- [x] **An account, if you want one.** Sign-up, a profile and sync run on Supabase, see `supabase/`. The jury did not ask for it. Tested against Supabase on one Mac, not yet deployed.

## Needs you

- [ ] **Deploy the backend.** Needs your Supabase account. The steps are in `supabase/README.md`.
- [ ] **Release it** (11 jurors). Merge the branch, then push a tag such as `v0.2.0`. The pipeline makes a draft release.
- [ ] **Sign it** (6 jurors). Needs an Apple Developer account, and a certificate for Windows. Until then the system warns everyone who downloads Cargo.
- [ ] **Let it update itself** (5 jurors). On macOS this only works once the app is signed, so it comes after that.

## Next to build

- [ ] **Passwords.** No saving or filling in, and none are imported. Whether password manager extensions work has not been tested.
- [ ] **Passkeys saved on a Mac.** The ones on your phone work: scan the code Cargo shows. Apple keeps the ones on the Mac for browsers it approved, which takes a paid developer account, Apple's yes and some code. How phones talk to Cargo was tested against another project's code, and nobody has reviewed it for security.
- [ ] **Linux and Windows.** The tests have only run on macOS. The pipeline covers Linux after the first pull request, and Windows not at all.
- [ ] **A newer engine.** Electron 45 is the newest there is, and has Chromium 156. Chrome is at 160. Electron brings security fixes over, but later than Chrome.
- [ ] **A faster start.** Chrome opens a page in 298 ms, Cargo in 382 ms.
- [ ] **Protected video.** Netflix and similar services need Widevine, which Cargo does not have.
- [ ] **The rules of the extension stores.** Nobody has checked whether the Chrome Web Store and Firefox Add-ons allow other browsers to install from them, or to translate what they install.
- [ ] **Other people.** Five strangers who use it for a week will say more than any jury of Claudes. An outside look at its security, too.

A phone version is not on this list. It is a lot of work, and Cargo is about leaving things out.
