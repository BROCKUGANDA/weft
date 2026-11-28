namespace Weft.EditorTools
{
    /// <summary>
    /// Deterministic scene GUIDs. SceneBuilder writes .meta files with exactly
    /// these GUIDs so ProjectSettings/EditorBuildSettings.asset references
    /// resolve the moment scenes are generated. Validator checks agreement.
    /// </summary>
    public static class WeftSceneGuids
    {
        public const string Boot = "e7f4c2a89d3b4f0e9a1c5d6e8b2f4a7c";
        public const string Loom = "b3d5e6f7a8b9c0d1e2f3a4b5c6d7e8f9";
        public const string Foundry = "c4d6e7f8a9b0c1d2e3f4a5b6c7d8e9f0";
        public const string Theatre = "d5e7f8a9b0c1d2e3f4a5b6c7d8e9f0a1";
        public const string Replay = "e6f8a9b0c1d2e3f4a5b6c7d8e9f0a1b2";
        public const string Arena = "f7a9b0c1d2e3f4a5b6c7d8e9f0a1b2c3";
        public const string Guard = "a8b0c1d2e3f4a5b6c7d8e9f0a1b2c3d4";

        public static string For(string sceneName)
        {
            switch (sceneName)
            {
                case "Boot": return Boot;
                case "Loom": return Loom;
                case "Foundry": return Foundry;
                case "Theatre": return Theatre;
                case "Replay": return Replay;
                case "Arena": return Arena;
                case "Guard": return Guard;
                default: return null;
            }
        }
    }
}
