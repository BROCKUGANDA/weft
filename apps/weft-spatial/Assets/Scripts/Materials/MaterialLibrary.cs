using System;
using UnityEngine;
using Weft.Core;

namespace Weft.Materials
{
    /// <summary>Material vocabulary — the seven token materials, no default Unity look.</summary>
    public enum WeftMaterial
    {
        ObsidianGlass,   // dark glass panels
        SmokedCrystal,   // raised crystal surfaces, high fresnel
        BrushedTitanium, // structural frames, docks
        FiberLight,      // flowing filaments (data/control/result/retry)
        CeramicPearl,    // light-mode panels, inert objects
        HolographicMesh, // preview/ghost volumes
        WarningFracture  // fracture overlays, emergency affordances
    }

    /// <summary>
    /// Compiles the seven WEFT materials from the token document + Weft URP
    /// shaders, and keeps them theme-reactive. Materials are built once and
    /// shared; per-object variation happens through MaterialPropertyBlocks.
    /// </summary>
    public sealed class MaterialLibrary
    {
        private static MaterialLibrary _instance;
        public static MaterialLibrary Instance => _instance ??= new MaterialLibrary();

        private Material[] _materials;
        private Shader[] _shaders;

        private static readonly string[] ShaderNames =
        {
            "Weft/ObsidianGlass",
            "Weft/SmokedCrystal",
            "Weft/BrushedTitanium",
            "Weft/FiberLight",
            "Weft/CeramicPearl",
            "Weft/HolographicMesh",
            "Weft/WarningFracture"
        };

        private static readonly WeftMaterial[] ShaderOrder =
        {
            WeftMaterial.ObsidianGlass,
            WeftMaterial.SmokedCrystal,
            WeftMaterial.BrushedTitanium,
            WeftMaterial.FiberLight,
            WeftMaterial.CeramicPearl,
            WeftMaterial.HolographicMesh,
            WeftMaterial.WarningFracture
        };

        public bool Initialized { get; private set; }

        public void Initialize()
        {
            if (Initialized) return;

            var tokens = DesignTokenImporter.GetOrFallback();
            _shaders = new Shader[ShaderNames.Length];
            _materials = new Material[ShaderNames.Length];

            for (int i = 0; i < ShaderOrder.Length; i++)
            {
                var spec = tokens.Materials.TryGetValue(MaterialKey(ShaderOrder[i]), out var s)
                    ? s
                    : FallbackSpec(ShaderOrder[i]);
                _shaders[(int)ShaderOrder[i]] = Shader.Find(ShaderNames[i]);
                _materials[(int)ShaderOrder[i]] = Compile(spec, _shaders[(int)ShaderOrder[i]]);
            }

            Initialized = true;
        }

        public Material Get(WeftMaterial material)
        {
            if (!Initialized) Initialize();
            var index = (int)material;
            if (_materials == null || index < 0 || index >= _materials.Length || _materials[index] == null)
            {
                // Never null — fall back to a plain transparent material.
                var fallback = new Material(Shader.Find("Weft/ObsidianGlass"));
                return fallback;
            }
            return _materials[index];
        }

        public Shader ShaderFor(WeftMaterial material)
        {
            if (!Initialized) Initialize();
            var index = (int)material;
            return _shaders != null && index < _shaders.Length ? _shaders[index] : null;
        }

        /// <summary>Applies theme-reactive uniforms (called by ThemeManager).</summary>
        public void ApplyTheme(ThemeSpec theme)
        {
            if (theme == null || _materials == null) return;
            var panel = _materials[(int)WeftMaterial.ObsidianGlass];
            if (panel != null) panel.SetFloat("_PanelOpacity", theme.panelOpacity);

            var fiber = _materials[(int)WeftMaterial.FiberLight];
            if (fiber != null) fiber.SetColor("_BaseColor", theme.accent);

            var fracture = _materials[(int)WeftMaterial.WarningFracture];
            if (fracture != null) fracture.SetColor("_BaseColor", theme.critical);

            var holo = _materials[(int)WeftMaterial.HolographicMesh];
            if (holo != null) holo.SetColor("_BaseColor", theme.accentSecondary);
        }

        private static Material Compile(MaterialSpec spec, Shader shader)
        {
            if (shader == null)
            {
                Debug.LogWarning("[MaterialLibrary] Shader missing for " + spec.name + "; using fallback");
                shader = Shader.Find("Sprites/Default");
                if (shader == null) return new Material(Shader.Find("Unlit/Color"));
            }
            var material = new Material(shader)
            {
                hideFlags = HideFlags.DontSave
            };
            material.SetColor("_BaseColor", spec.baseColor);
            material.SetFloat("_Opacity", spec.opacity);
            material.SetFloat("_Roughness", spec.roughness);
            material.SetFloat("_Metallic", spec.metallic);
            material.SetFloat("_FresnelPower", 1f + (1f - spec.fresnel) * 3f);
            material.SetFloat("_EmissionBoost", spec.emissive);
            return material;
        }

        private static string MaterialKey(WeftMaterial material)
        {
            switch (material)
            {
                case WeftMaterial.ObsidianGlass: return "obsidian-glass";
                case WeftMaterial.SmokedCrystal: return "smoked-crystal";
                case WeftMaterial.BrushedTitanium: return "brushed-titanium";
                case WeftMaterial.FiberLight: return "fiber-light";
                case WeftMaterial.CeramicPearl: return "ceramic-pearl";
                case WeftMaterial.HolographicMesh: return "holographic-mesh";
                case WeftMaterial.WarningFracture: return "warning-fracture";
                default: return "obsidian-glass";
            }
        }

        private static MaterialSpec FallbackSpec(WeftMaterial material)
        {
            var tokens = DesignTokenImporter.GetOrFallback();
            var theme = tokens.DefaultThemeId != null && tokens.Themes.TryGetValue(tokens.DefaultThemeId, out var t) ? t : null;
            Color accent = theme != null ? theme.accent : Color.cyan;
            switch (material)
            {
                case WeftMaterial.SmokedCrystal: return new MaterialSpec { name = "smoked-crystal", baseColor = new Color(0.11f, 0.16f, 0.21f, 0.9f), opacity = 0.9f, roughness = 0.06f, metallic = 0.15f, fresnel = 0.85f };
                case WeftMaterial.BrushedTitanium: return new MaterialSpec { name = "brushed-titanium", baseColor = new Color(0.36f, 0.41f, 0.46f, 1f), roughness = 0.42f, metallic = 0.92f, fresnel = 0.25f };
                case WeftMaterial.FiberLight: return new MaterialSpec { name = "fiber-light", baseColor = accent, roughness = 0.2f, fresnel = 0.4f, emissive = 2.4f };
                case WeftMaterial.CeramicPearl: return new MaterialSpec { name = "ceramic-pearl", baseColor = new Color(0.88f, 0.91f, 0.9f, 1f), roughness = 0.55f, metallic = 0.02f, fresnel = 0.3f };
                case WeftMaterial.HolographicMesh: return new MaterialSpec { name = "holographic-mesh", baseColor = theme != null ? theme.accentSecondary : Color.blue, opacity = 0.35f, roughness = 0.9f, fresnel = 0.2f, emissive = 0.8f };
                case WeftMaterial.WarningFracture: return new MaterialSpec { name = "warning-fracture", baseColor = theme != null ? theme.critical : Color.red, opacity = 0.9f, roughness = 0.7f, metallic = 0.05f, fresnel = 0.5f, emissive = 1.2f };
                default: return new MaterialSpec { name = "obsidian-glass", baseColor = new Color(0.043f, 0.055f, 0.075f, 0.72f), opacity = 0.72f, roughness = 0.18f, metallic = 0.05f, fresnel = 0.6f };
            }
        }
    }
}
