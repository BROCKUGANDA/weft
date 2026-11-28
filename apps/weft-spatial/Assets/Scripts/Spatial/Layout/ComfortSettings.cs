using System;
using UnityEngine;
using Weft.Animation;

namespace Weft.Spatial.Layout
{
    /// <summary>
    /// User comfort configuration: viewing distance, panel scale, motion
    /// intensity / reduced motion, text scale and sound volume. Persisted to
    /// the local store (non-sensitive view state only) and applied live to
    /// MotionProfile and WeftText.
    /// </summary>
    public sealed class ComfortSettings : MonoBehaviour
    {
        private static ComfortSettings _instance;
        public static ComfortSettings Instance
        {
            get
            {
                if (_instance == null)
                {
                    var host = new GameObject("[WeftComfortSettings]");
                    DontDestroyOnLoad(host);
                    _instance = host.AddComponent<ComfortSettings>();
                }
                return _instance;
            }
        }

        [Range(0.7f, 2f)] public float TextScale = 1f;
        [Range(0.6f, 2f)] public float PanelDistance = 1f;   // multiplier on token panelDistanceM
        [Range(0.6f, 1.6f)] public float PanelScale = 1f;
        [Range(0f, 1.5f)] public float MotionIntensity = 1f;
        [Range(0f, 1f)] public float SoundVolume = 1f;
        public bool ReducedMotion;
        public bool SeatedLayout = true;

        public event Action Changed;

        private Weft.Data.ILocalStore _store;
        private const string PersistKey = "weft/comfort";

        private void Awake()
        {
            if (_instance != null && _instance != this)
            {
                Destroy(gameObject);
                return;
            }
            _instance = this;
            _store = Weft.Data.ServiceLocator.Get<Weft.Data.ILocalStore>();
            Load();
            Apply();
        }

        public void Apply()
        {
            MotionProfile.ReducedMotion = ReducedMotion;
            MotionProfile.TextScale = TextScale;
            MotionProfile.Intensity = ReducedMotion ? 0f : MotionIntensity;
            var handler = Changed;
            if (handler != null) handler();
        }

        public void SetTextScale(float value)
        {
            TextScale = Mathf.Clamp(value, 0.7f, 2f);
            Apply();
            Persist();
        }

        public void SetReducedMotion(bool reduced)
        {
            ReducedMotion = reduced;
            Apply();
            Persist();
        }

        public void SetSoundVolume(float value)
        {
            SoundVolume = Mathf.Clamp01(value);
            Apply();
            Persist();
        }

        public void SetPanelDistance(float multiplier)
        {
            PanelDistance = Mathf.Clamp(multiplier, 0.6f, 2f);
            Apply();
            Persist();
        }

        private void Load()
        {
            if (_store == null) return;
            if (_store.TryGet(PersistKey, out var json) &&
                Weft.Data.JsonNode.TryParse(json, out var node) && node.Kind == Weft.Data.JsonKind.Object)
            {
                TextScale = (float)node.Num("textScale", TextScale);
                PanelDistance = (float)node.Num("panelDistance", PanelDistance);
                PanelScale = (float)node.Num("panelScale", PanelScale);
                MotionIntensity = (float)node.Num("motionIntensity", MotionIntensity);
                SoundVolume = (float)node.Num("soundVolume", SoundVolume);
                ReducedMotion = node.Bool("reducedMotion", ReducedMotion);
                SeatedLayout = node.Bool("seatedLayout", SeatedLayout);
            }
        }

        private void Persist()
        {
            if (_store == null) return;
            var node = Weft.Data.JsonNode.Object();
            node.Set("textScale", Weft.Data.JsonNode.FromNumber(TextScale));
            node.Set("panelDistance", Weft.Data.JsonNode.FromNumber(PanelDistance));
            node.Set("panelScale", Weft.Data.JsonNode.FromNumber(PanelScale));
            node.Set("motionIntensity", Weft.Data.JsonNode.FromNumber(MotionIntensity));
            node.Set("soundVolume", Weft.Data.JsonNode.FromNumber(SoundVolume));
            node.Set("reducedMotion", Weft.Data.JsonNode.FromBool(ReducedMotion));
            node.Set("seatedLayout", Weft.Data.JsonNode.FromBool(SeatedLayout));
            _store.Set(PersistKey, node.ToString());
        }

        public void ResetForTests()
        {
            TextScale = 1f;
            PanelDistance = 1f;
            PanelScale = 1f;
            MotionIntensity = 1f;
            SoundVolume = 1f;
            ReducedMotion = false;
            SeatedLayout = true;
        }
    }
}
