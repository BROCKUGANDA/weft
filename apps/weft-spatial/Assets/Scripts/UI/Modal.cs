using UnityEngine;
using Weft.Spatial.Layout;

namespace Weft.UI
{
    /// <summary>
    /// Modal surface: centered raised panel that blocks interaction with the
    /// workspace beneath until resolved. Hosts ConfirmationSurface and
    /// ErrorScreen content. One modal at a time; stacked requests queue.
    /// </summary>
    public sealed class Modal : MonoBehaviour
    {
        private static Modal _instance;
        private GameObject _surface;
        private Transform _contentHost;

        public static Modal Instance => _instance;

        private void Awake()
        {
            if (_instance != null && _instance != this)
            {
                Destroy(gameObject);
                return;
            }
            _instance = this;
            DontDestroyOnLoad(gameObject);
        }

        public Transform Open(float widthMeters = 0.6f, float heightMeters = 0.4f)
        {
            if (_surface != null) Close();

            _surface = new GameObject("WeftModal", typeof(RectTransform));
            _surface.transform.SetParent(transform, false);
            var canvas = UiFactory.Canvas(_surface, widthMeters, heightMeters, 100);
            canvas.worldCamera = Camera.main;
            var canvasRect = (RectTransform)canvas.transform;

            UiFactory.Backing(canvas.transform, "ModalBacking", Vector2.zero, canvasRect.sizeDelta,
                ThemeManager.Instance.RaisedMaterial);

            var content = new GameObject("ModalContent", typeof(RectTransform));
            content.transform.SetParent(canvas.transform, false);
            var contentRect = (RectTransform)content.transform;
            contentRect.anchorMin = Vector2.zero;
            contentRect.anchorMax = Vector2.one;
            contentRect.offsetMin = new Vector2(24f, 24f);
            contentRect.offsetMax = new Vector2(-24f, -24f);
            _contentHost = content.transform;

            // Position in front of the user; comfort settings govern distance.
            var camera = Camera.main;
            if (camera != null)
            {
                var forward = camera.transform.forward;
                _surface.transform.position = camera.transform.position + forward.normalized *
                    (1.2f * (ComfortSettings.Instance != null ? ComfortSettings.Instance.PanelDistance : 1f));
                _surface.transform.rotation = Quaternion.LookRotation(forward, Vector3.up);
            }

            return _contentHost;
        }

        public void Close()
        {
            if (_surface != null) Destroy(_surface);
            _surface = null;
            _contentHost = null;
        }
    }
}
