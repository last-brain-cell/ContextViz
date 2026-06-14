# Code signing

Unsigned builds still run, but macOS Gatekeeper and Windows SmartScreen warn
users (and the macOS install-script binary needs `xattr -d com.apple.quarantine`,
which `install.sh` already does). Signing removes those warnings.

By default the release workflow builds **unsigned** installers. To sign macOS
builds you add the secrets below **and** re-wire them into the Tauri build step
(they're deliberately not wired by default, because `tauri-action` attempts
signing whenever `APPLE_CERTIFICATE` is merely *defined* — even empty — which
breaks the build when no cert exists). The certificate material must come from
your own developer accounts; it cannot be generated here.

After adding the secrets, restore the `env:` block on the
"Build + upload Tauri app to the release" step in `release.yml`:

```yaml
        env:
          GITHUB_TOKEN: ${{ secrets.GITHUB_TOKEN }}
          APPLE_CERTIFICATE: ${{ secrets.APPLE_CERTIFICATE }}
          APPLE_CERTIFICATE_PASSWORD: ${{ secrets.APPLE_CERTIFICATE_PASSWORD }}
          APPLE_SIGNING_IDENTITY: ${{ secrets.APPLE_SIGNING_IDENTITY }}
          APPLE_ID: ${{ secrets.APPLE_ID }}
          APPLE_PASSWORD: ${{ secrets.APPLE_PASSWORD }}
          APPLE_TEAM_ID: ${{ secrets.APPLE_TEAM_ID }}
```

`tauri-action` then signs **and notarizes** the macOS app and signs the bundled
backend sidecar inside it.

## macOS (Apple Developer account required)

1. In your Apple Developer account create a **Developer ID Application**
   certificate, export it from Keychain as a `.p12`, then base64-encode it:
   ```bash
   base64 -i DeveloperID.p12 | pbcopy
   ```
2. Create an **app-specific password** (appleid.apple.com → Sign-In and Security)
   for notarization, and note your 10-character **Team ID**.
3. Add the secrets:
   ```bash
   gh secret set APPLE_CERTIFICATE                 # base64 of the .p12
   gh secret set APPLE_CERTIFICATE_PASSWORD        # the .p12 export password
   gh secret set APPLE_SIGNING_IDENTITY            # "Developer ID Application: Name (TEAMID)"
   gh secret set APPLE_ID                          # your Apple ID email
   gh secret set APPLE_PASSWORD                    # the app-specific password
   gh secret set APPLE_TEAM_ID                     # the 10-char Team ID
   ```

## Windows (code-signing certificate required)

Tauri signs the `.exe`/`.msi`/NSIS bundle via a certificate thumbprint. With an
OV/EV `.pfx`:

1. Add the cert + password as secrets:
   ```bash
   gh secret set WINDOWS_CERTIFICATE            # base64 of the .pfx
   gh secret set WINDOWS_CERTIFICATE_PASSWORD   # the .pfx password
   ```
2. In `desktop/src-tauri/tauri.conf.json` add under `bundle`:
   ```json
   "windows": {
     "certificateThumbprint": "<THUMBPRINT>",
     "digestAlgorithm": "sha256",
     "timestampUrl": "http://timestamp.digicert.com"
   }
   ```
3. Import the cert into the runner's store before the Tauri build step, e.g. add
   to the `windows-latest` matrix leg:
   ```yaml
   - if: runner.os == 'Windows'
     run: |
       $b = [Convert]::FromBase64String($env:WINDOWS_CERTIFICATE)
       Set-Content cert.pfx -Value $b -Encoding Byte
       Import-PfxCertificate -FilePath cert.pfx -CertStoreLocation Cert:\CurrentUser\My `
         -Password (ConvertTo-SecureString $env:WINDOWS_CERTIFICATE_PASSWORD -AsPlainText -Force)
     env:
       WINDOWS_CERTIFICATE: ${{ secrets.WINDOWS_CERTIFICATE }}
       WINDOWS_CERTIFICATE_PASSWORD: ${{ secrets.WINDOWS_CERTIFICATE_PASSWORD }}
   ```

> Modern alternative: **Azure Trusted Signing** (no long-lived `.pfx`) — see the
> `azure/trusted-signing-action` GitHub Action.

If no signing secrets are present, the workflow still produces working but
unsigned installers.
