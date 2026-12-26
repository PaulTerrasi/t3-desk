# Verify a Desk release offline

Desk is a desktop frontend for one exact T3 Code Nightly. A custom frontend has desktop permissions. Review the source and trust the publisher before using it.

1. Obtain this verifier and [public key](release.pub) independently of the release. Review the verifier. Confirm the fingerprint below through an independent channel and pin it before accepting any transfer. Never run a verifier supplied with an untrusted bundle.
2. Approve the **full source commit** independently. The source branches are `desk` for the original version and `desk-<full Nightly version>` for newer versions. Use the exact commit, even when a branch advances. Compare the code against the official release tag. The signature authenticates a publisher. It does not prove that the bundle was built from that source. Rebuild and compare when required by your trust policy. Otherwise stay bundled.
3. Download the matching signed tar.gz asset from [Releases](https://github.com/PaulTerrasi/t3-desk/releases) or copy it using one-way offline media. GitHub’s automatic source downloads are separate. The release directory can also travel offline. It must contain exactly `manifest.json`, `manifest.json.sig` and `web/`, including hidden assets. Keep it read-only. No accounts, device connection, shared folder or return path are required.
4. From this trusted directory run the commands below on macOS with Python 3.10+ and OpenSSH. Replace the two placeholders. The verifier checks the local app's version and identifier, the pinned key, signature, channel, tag, source, complete file list and file hashes. It rejects links and unexpected files. It does not switch the app.

```sh
ssh-keygen -lf release.pub -E sha256
# For a downloaded asset, choose a new local folder.
python3 -I verify.py /path/to/asset.tar.gz --source APPROVED_FULL_COMMIT --extract-to /path/to/release
# To verify an already expanded release, use the directory directly.
python3 -I verify.py /path/to/release --source APPROVED_FULL_COMMIT
```

The Ed25519 fingerprint is `SHA256:FkRrMtlBy6svL3kNntluK6B+3H6oH1S4H2zip3I3C18`. The default application is T3 Code (Nightly) under Applications. Use `--app` for another local copy. Verification prints the SHA-256 identifier of the signed manifest. Compare it to the approved release identifier.

5. Check the running version in About. After saving drafts, use **View → Use Custom Frontend** and select the verified **web** subdirectory only. On desktop, Desk checks the running version and Nightly channel before loading the main app. A mismatch, absent version, failed check or five-second timeout requests bundled recovery. If the bridge is unavailable, the page cannot perform that action itself.
6. For a bad launch use **View → Restore Bundled Frontend**, even from a blank window. Only return to a previously verified release for the **same exact** Nightly. Repeat verification after any copy, before switching or after an app update. Never edit an active folder in place.

## Reproduce the build

Start with a clean checkout of the approved commit and fetch its exact public upstream tag. Use the pinned Node and pnpm versions and frozen lockfile. Run `vp run check` from the root. In `apps/web` unset `VITE_HTTP_URL` and `VITE_WS_URL`, set `APP_VERSION` to the exact version without the leading v, `VITE_RELEASE_CHANNEL=nightly` and `T3CODE_WEB_SOURCEMAP=0`, then run `vp build`. Compare the resulting dist file inventory with the verified manifest. The patch digest covers the binary full-index Git diff from the official tag to the approved source under apps/web and packages/client-runtime. Stop on unexplained differences.
