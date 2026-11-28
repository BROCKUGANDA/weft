using NUnit.Framework;
using UnityEngine;
using Weft.Materials;
using Weft.UI;

namespace Weft.Tests
{
    /// <summary>Token parsing + theme switching against the real token document.</summary>
    public sealed class ThemeManagerTests
    {
        private const string TokenJson =
        @"{
  ""meta"": { ""name"": ""WEFT Design System"", ""version"": ""0.1.0"", ""themes"": [""obsidian-loom"", ""porcelain-studio"", ""nocturne-contrast""] },
  ""themes"": {
    ""obsidian-loom"": { ""background"": ""#07090D"", ""surface"": ""#111720"", ""surfaceRaised"": ""#171F2A"", ""surfaceOverlay"": ""#1D2935"", ""border"": ""#293744"", ""borderStrong"": ""#3C4A57"", ""textPrimary"": ""#E1E8E5"", ""textSecondary"": ""#9DA6B1"", ""textTertiary"": ""#798591"", ""accent"": ""#65E4D1"", ""accentSecondary"": ""#729BFA"", ""success"": ""#8BCFAD"", ""warning"": ""#E5A875"", ""critical"": ""#E4574C"", ""unknown"": ""#798591"", ""pending"": ""#65E4D1"", ""blocked"": ""#B69CEB"", ""offline"": ""#5D6975"", ""selection"": ""#65E4D1"", ""panelOpacity"": 0.82, ""motionIntensity"": 1, ""bloomIntensity"": 0.6 },
    ""porcelain-studio"": { ""background"": ""#F0EEE8"", ""surface"": ""#FFFFFF"", ""surfaceRaised"": ""#F7F5F0"", ""surfaceOverlay"": ""#FFFFFF"", ""border"": ""#D6D5CF"", ""borderStrong"": ""#B9B7AE"", ""textPrimary"": ""#14181D"", ""textSecondary"": ""#4A545E"", ""textTertiary"": ""#6C7681"", ""accent"": ""#1C7F72"", ""accentSecondary"": ""#3A5FBF"", ""success"": ""#2F7D51"", ""warning"": ""#9A5A18"", ""critical"": ""#A83227"", ""unknown"": ""#6C7681"", ""pending"": ""#1C7F72"", ""blocked"": ""#5B3E9E"", ""offline"": ""#8B939C"", ""selection"": ""#1C7F72"", ""panelOpacity"": 0.94, ""motionIntensity"": 0.8, ""bloomIntensity"": 0.15 },
    ""nocturne-contrast"": { ""background"": ""#000000"", ""surface"": ""#0B0E13"", ""surfaceRaised"": ""#111720"", ""surfaceOverlay"": ""#1D2935"", ""border"": ""#5D6975"", ""borderStrong"": ""#9DA6B1"", ""textPrimary"": ""#FFFFFF"", ""textSecondary"": ""#D6D5CF"", ""textTertiary"": ""#D6D5CF"", ""accent"": ""#7BFFE9"", ""accentSecondary"": ""#9DBBFF"", ""success"": ""#A8F0C8"", ""warning"": ""#FFC98A"", ""critical"": ""#FF8A7A"", ""unknown"": ""#D6D5CF"", ""pending"": ""#7BFFE9"", ""blocked"": ""#D3BCFF"", ""offline"": ""#9DA6B1"", ""selection"": ""#7BFFE9"", ""panelOpacity"": 0.95, ""motionIntensity"": 0.6, ""bloomIntensity"": 0.25 }
  }
}";

        [OneTimeSetUp]
        public void LoadTokens()
        {
            Assert.IsTrue(DesignTokenImporter.LoadFromString(TokenJson, out var error), error);
        }

        [Test]
        public void Tokens_ParseThreeThemes()
        {
            var tokens = DesignTokenImporter.GetOrFallback();
            Assert.AreEqual(3, tokens.Themes.Count);
            Assert.IsTrue(tokens.Themes.ContainsKey("obsidian-loom"));
            Assert.IsTrue(tokens.Themes.ContainsKey("porcelain-studio"));
            Assert.IsTrue(tokens.Themes.ContainsKey("nocturne-contrast"));
        }

        [Test]
        public void ObsidianTheme_AppliesAccentColors()
        {
            var manager = ThemeManager.Instance;
            manager.Initialize();
            manager.Apply("obsidian-loom");
            var theme = manager.Active;
            Assert.IsNotNull(theme);
            Assert.AreEqual(new Color(0x65 / 255f, 0xE4 / 255f, 0xD1 / 255f), theme.accent);
            Assert.AreEqual(0.82f, theme.panelOpacity, 0.001f);
        }

        [Test]
        public void NocturneContrast_HasDistinctCritical()
        {
            var manager = ThemeManager.Instance;
            manager.Initialize();
            Assert.IsTrue(manager.Apply("nocturne-contrast"));
            var theme = manager.Active;
            Assert.AreEqual(new Color(0xFF / 255f, 0x8A / 255f, 0x7A / 255f), theme.critical);
            Assert.AreEqual(0.6f, theme.motionIntensity, 0.001f);
        }

        [Test]
        public void UnknownTheme_FallsBackWithoutThrow()
        {
            var manager = ThemeManager.Instance;
            manager.Initialize();
            Assert.IsFalse(manager.Apply("does-not-exist"), "unknown theme must be rejected, not invented");
            Assert.AreEqual("obsidian-loom", manager.ActiveThemeName, "active theme unchanged after rejection");
        }

        [Test]
        public void StreamingTokens_AreThePackageTokens()
        {
            // The StreamingAssets copy must equal the package source (verbatim sync).
            // dataPath = <repo>/apps/weft-spatial/Assets → walk up three levels.
            var dir = System.IO.Directory.GetParent(Application.dataPath);          // apps/weft-spatial
            dir = dir.Parent;                                                       // apps
            dir = dir.Parent;                                                       // repo root
            Assert.IsNotNull(dir, "repo root must resolve");
            var packagePath = System.IO.Path.Combine(dir.FullName, "packages/design-tokens/src/tokens.json");
            if (!System.IO.File.Exists(packagePath))
            {
                Assert.Ignore("Package source not reachable from this checkout layout");
                return;
            }
            var streaming = System.IO.File.ReadAllText(System.IO.Path.Combine(Application.streamingAssetsPath, "design-tokens.json"));
            var package = System.IO.File.ReadAllText(packagePath);
            Assert.AreEqual(package.Trim(), streaming.Trim(), "StreamingAssets/design-tokens.json must be a verbatim copy");
        }
    }
}
