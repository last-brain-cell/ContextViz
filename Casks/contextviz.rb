# Homebrew cask for the ContextViz desktop app.
#
# Publish this to a tap so users can `brew install`:
#   1. Create a repo named `last-brain-cell/homebrew-tap`.
#   2. Copy this file to `Casks/contextviz.rb` in that repo.
#   3. Users then run:
#        brew tap last-brain-cell/tap
#        brew install --cask contextviz
#
# Per release, bump `version` and replace `sha256` with the real hash of the .dmg
# (`shasum -a 256 ContextViz_<version>_aarch64.dmg`). `:no_check` keeps it working
# in the meantime; pin a real hash before wide distribution.
cask "contextviz" do
  version "0.1.0"
  sha256 :no_check

  url "https://github.com/last-brain-cell/ContextViz/releases/download/v#{version}/ContextViz_#{version}_aarch64.dmg",
      verified: "github.com/last-brain-cell/ContextViz/"
  name "ContextViz"
  desc "X-ray your Claude Code context"
  homepage "https://github.com/last-brain-cell/ContextViz"

  # Desktop builds are arm64-only and currently unsigned; clear the quarantine
  # flag on install so Gatekeeper doesn't block first launch.
  depends_on arch: :arm64

  app "ContextViz.app"

  postflight do
    system_command "/usr/bin/xattr",
                   args: ["-dr", "com.apple.quarantine", "#{appdir}/ContextViz.app"],
                   sudo: false
  end

  zap trash: [
    "~/Library/Application Support/com.contextviz.app",
    "~/Library/Caches/com.contextviz.app",
    "~/Library/Preferences/com.contextviz.app.plist",
  ]
end
