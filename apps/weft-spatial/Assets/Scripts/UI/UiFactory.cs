using UnityEngine;
using UnityEngine.UI;
using TMPro;

namespace Weft.UI
{
    /// <summary>
    /// Programmatic UI construction for the generated scenes: every widget is a
    /// real object with WEFT materials, type scale and glyphs. No default Unity
    /// look — there are no stock sprites or fonts in this client.
    /// </summary>
    public static class UiFactory
    {
        public static Canvas Canvas(GameObject host, float widthMeters, float heightMeters, int sortingOrder = 0)
        {
            var canvas = host.AddComponent<Canvas>();
            canvas.renderMode = RenderMode.WorldSpace;
            canvas.worldCamera = Camera.main;
            canvas.sortingOrder = sortingOrder;
            // 1 canvas unit = 1 cm at panel scale; px-per-meter basis of 100.
            const float PixelsPerMeter = 100f;
            var rect = canvas.GetComponent<RectTransform>();
            rect.sizeDelta = new Vector2(widthMeters * PixelsPerMeter, heightMeters * PixelsPerMeter);
            return canvas;
        }

        public static GameObject Backing(Transform parent, string name, Vector2 anchoredPosition, Vector2 size, Material material)
        {
            var go = new GameObject(name, typeof(RectTransform), typeof(Image));
            SetLayerSafe(go, "WeftPanel");
            go.transform.SetParent(parent, false);
            var rect = (RectTransform)go.transform;
            rect.sizeDelta = size;
            rect.anchoredPosition = anchoredPosition;
            var image = go.GetComponent<Image>();
            image.material = material != null ? material : ThemeManager.Instance.PanelMaterial;
            image.color = Color.white; // material carries the WEFT look
            image.raycastTarget = true;
            return go;
        }

        public static TextMeshProUGUI Label(Transform parent, string name, string text, string typeScaleId,
            Vector2 anchoredPosition, Vector2 size, TextAnchor alignment = TextAnchor.UpperLeft)
        {
            var go = new GameObject(name, typeof(RectTransform), typeof(TextMeshProUGUI));
            go.transform.SetParent(parent, false);
            var rect = (RectTransform)go.transform;
            rect.sizeDelta = size;
            rect.anchoredPosition = anchoredPosition;
            var tmp = go.GetComponent<TextMeshProUGUI>();
            tmp.text = text ?? string.Empty;
            tmp.alignment = (TextAlignmentOptions)((int)alignment);
            tmp.raycastTarget = false;
            tmp.enableWordWrapping = true;
            var weftText = go.AddComponent<WeftText>();
            weftText.TypeId = typeScaleId;
            return tmp;
        }

        public static Image Glyph(Transform parent, string name, string family, string glyph, Vector2 anchoredPosition, Vector2 size, Color color)
        {
            var go = new GameObject(name, typeof(RectTransform), typeof(Image));
            go.transform.SetParent(parent, false);
            var rect = (RectTransform)go.transform;
            rect.sizeDelta = size;
            rect.anchoredPosition = anchoredPosition;
            var image = go.GetComponent<Image>();
            image.sprite = GlyphLibrary.Instance.GetSprite(family, glyph);
            image.color = color;
            image.raycastTarget = false;
            // Color-independent status: glyphs always pair with text labels
            // added by the owning widget; the image is never the sole signal.
            return image;
        }

        public static GameObject Spacer(Transform parent, string name, Vector2 size)
        {
            var go = new GameObject(name, typeof(RectTransform));
            go.transform.SetParent(parent, false);
            ((RectTransform)go.transform).sizeDelta = size;
            return go;
        }

        /// <summary>Layer assignment that survives a missing layer (never throws).</summary>
        public static void SetLayerSafe(GameObject go, string layerName)
        {
            if (go == null) return;
            int layer = LayerMask.NameToLayer(layerName);
            if (layer >= 0) go.layer = layer;
        }
    }
}
