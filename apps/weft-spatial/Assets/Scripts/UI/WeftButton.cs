using System;
using UnityEngine;
using UnityEngine.Events;
using UnityEngine.EventSystems;
using TMPro;
using Weft.Spatial.Interaction;

namespace Weft.UI
{
    /// <summary>
    /// WEFT button: glass backing, glyph, label; states via shape/glyph/label
    /// (color-independent). Uses the shared InputStateMachine. No default Unity
    /// button chrome.
    /// </summary>
    public sealed class WeftButton : MonoBehaviour, IPointerEnterHandler, IPointerExitHandler, IPointerClickHandler
    {
        private InputStateMachine _state;
        private Image _backing;
        private TMP_Text _label;
        private UnityAction _onClick;

        public bool Interactable = true;

        public event Action Clicked;

        public static WeftButton Create(Transform parent, string name, string label, UnityAction onClick)
        {
            var host = new GameObject(name, typeof(RectTransform));
            host.transform.SetParent(parent, false);
            var button = host.AddComponent<WeftButton>();
            button._onClick = onClick;
            var rect = (RectTransform)host.transform;
            rect.sizeDelta = new Vector2(220f, 52f);

            button._backing = UiFactory.Backing(host.transform, "ButtonBacking", Vector2.zero, rect.sizeDelta,
                ThemeManager.Instance.PanelMaterial).GetComponent<Image>();
            button._label = UiFactory.Label(host.transform, "ButtonLabel", label, "body",
                Vector2.zero, rect.sizeDelta, TextAnchor.MiddleCenter);

            var glyph = UiFactory.Glyph(host.transform, "ButtonGlyph", "navigation", "settings",
                new Vector2(-rect.sizeDelta.x * 0.5f + 24f, 0f), new Vector2(20f, 20f),
                ThemeManager.Instance.Active != null ? ThemeManager.Instance.Active.accent : Color.cyan);
            glyph.gameObject.SetActive(false);

            return button;
        }

        private void Awake()
        {
            _state = new InputStateMachine();
        }

        public void SetLabel(string value)
        {
            if (_label != null) _label.SetText(value ?? string.Empty);
        }

        public void SetEnabled(bool enabled)
        {
            Interactable = enabled;
            _state.Transition(enabled ? InputState.Idle : InputState.Disabled);
            if (_backing != null)
            {
                var theme = ThemeManager.Instance.Active;
                _backing.color = enabled && theme != null ? Color.white : new Color(0.8f, 0.8f, 0.8f, 0.5f);
            }
            if (_label != null) _label.alpha = enabled ? 1f : 0.45f;
        }

        public void OnPointerEnter(PointerEventData eventData)
        {
            if (Interactable) _state.Transition(InputState.Hover);
        }

        public void OnPointerExit(PointerEventData eventData)
        {
            if (Interactable) _state.Transition(InputState.Idle);
        }

        public void OnPointerClick(PointerEventData eventData)
        {
            if (!Interactable)
            {
                _state.Force(InputState.Blocked);
                return;
            }
            _state.Transition(InputState.Pressed);
            _state.Transition(InputState.Success);
            var click = Clicked;
            if (click != null) click();
            var action = _onClick;
            if (action != null) action();
        }
    }
}
