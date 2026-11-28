using System.IO;
using UnityEditor;
using UnityEngine;
using Weft.Materials;

namespace Weft.EditorTools
{
    /// <summary>
    /// Imports design tokens: copies packages/design-tokens/src/tokens.json into
    /// StreamingAssets (verbatim) and applies the values to shared materials.
    /// The package file stays the source of truth — this is a sync, not a fork.
    /// </summary>
    public sealed class WeftDesignTokenImporterWindow : EditorWindow
    {
        private string _status = "Ready.";

        [MenuItem("Weft/Design Tokens/Import from @weft/design-tokens", priority = 0)]
        public static void Open()
        {
            var window = GetWindow<WeftDesignTokenImporterWindow>("WEFT Design Tokens");
            window.minSize = new Vector2(420f, 200f);
        }

        private void OnGUI()
        {
            EditorGUILayout.HelpBox(
                "Copies packages/design-tokens/src/tokens.json → Assets/StreamingAssets/design-tokens.json " +
                "and validates it parses. The runtime importer (DesignTokenImporter) reads the StreamingAssets copy.",
                MessageType.Info);

            if (GUILayout.Button("Import & validate"))
            {
                Import();
            }

            EditorGUILayout.Space();
            EditorGUILayout.LabelField(_status, EditorStyles.wordWrappedLabel);
        }

        private void Import()
        {
            var root = FindRepoRoot();
            if (root == null)
            {
                _status = "Could not locate the repository root (packages/design-tokens) relative to this project.";
                return;
            }

            string source = Path.Combine(root, "packages/design-tokens/src/tokens.json");
            if (!File.Exists(source))
            {
                _status = "Source not found: " + source;
                return;
            }

            EnsureStreamingAssets();
            string destination = Path.Combine(Application.streamingAssetsPath, "design-tokens.json");
            File.Copy(source, destination, overwrite: true);
            AssetDatabase.Refresh();

            var json = File.ReadAllText(destination);
            if (!Weft.Data.JsonNode.TryParse(json, out var node) || !DesignTokens.TryParse(node, out var tokens))
            {
                _status = "Copied, but the document failed validation — check packages/design-tokens.";
                return;
            }

            _status = "Imported: " + tokens.Name + " v" + tokens.Version + " · " +
                      tokens.Themes.Count + " themes · " + tokens.Materials.Count + " materials · " +
                      tokens.TypeScale.Count + " type styles · " + tokens.AgentIdentityColors.Count + " identity colors";
        }

        internal static string FindRepoRoot()
        {
            // Walk upward from the project until a directory containing both
            // 'packages' and 'apps' appears.
            var dir = new DirectoryInfo(Path.GetDirectoryName(Application.dataPath));
            for (int i = 0; i < 8 && dir != null; i++)
            {
                if (Directory.Exists(Path.Combine(dir.FullName, "packages")) &&
                    Directory.Exists(Path.Combine(dir.FullName, "apps")))
                {
                    return dir.FullName;
                }
                dir = dir.Parent;
            }
            return null;
        }

        private static void EnsureStreamingAssets()
        {
            if (!AssetDatabase.IsValidFolder("Assets/StreamingAssets"))
            {
                AssetDatabase.CreateFolder("Assets", "StreamingAssets");
            }
        }
    }
}
