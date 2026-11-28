using UnityEngine;
using TMPro;

namespace Weft.UI
{
    /// <summary>
    /// Caption bar for audio cues (accessibility): docked near the bottom of
    /// the view, shows the caption text for every sound that plays. Appears
    /// even when audio is muted.
    /// </summary>
    public sealed class CaptionBar : MonoBehaviour
    {
        private static CaptionBar _instance;
        private TMPro.TextMeshProUGUI _caption;
        private GameObject _backing;
        private float _expireAt;

        public static void Show(string text)
        {
            if (string.IsNullOrEmpty(text)) return;
            Ensure();
            _instance.Render(text);
        }

        private static void Ensure()
        {
            if (_instance != null) return;
            var host = new GameObject("[WeftCaptions]");
            UnityEngine.Object.DontDestroyOnLoad(host);
            _instance = host.AddComponent<CaptionBar>();
        }

        private void Awake()
        {
            if (_instance != null && _instance != this)
            {
                Destroy(gameObject);
                return;
            }
            _instance = this;
            DontDestroyOnLoad(gameObject);

            var canvas = UiFactory.Canvas(gameObject, 0.6f, 0.08f, 95);
            var canvasRect = (RectTransform)canvas.transform;
            _backing = UiFactory.Backing(canvas.transform, "CaptionBacking", Vector2.zero, canvasRect.sizeDelta,
                ThemeManager.Instance.PanelMaterial);
            _caption = UiFactory.Label(canvas.transform, "CaptionText", string.Empty, "body",
                Vector2.zero, canvasRect.sizeDelta, TextAnchor.MiddleCenter);
        }

        private void Render(string text)
        {
            if (_caption != null) _caption.SetText(text);
            if (_backing != null) _backing.gameObject.SetActive(true);
            _expireAt = Time.unscaledTime + 2.4f;

            var camera = Camera.main;
            if (camera != null)
            {
                transform.position = camera.transform.position + camera.transform.forward * 0.85f - camera.transform.up * 0.28f;
                transform.rotation = Quaternion.LookRotation(camera.transform.forward, Vector3.up);
            }
        }

        private void Update()
        {
            if (_caption == null) return;
            if (Time.unscaledTime > _expireAt && _backing != null)
            {
                _backing.gameObject.SetActive(false);
                _caption.SetText(string.Empty);
            }
        }
    }
}
