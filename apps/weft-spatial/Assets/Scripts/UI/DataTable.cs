using UnityEngine;
using TMPro;

namespace Weft.UI
{
    /// <summary>
    /// Data table for panels (evaluation matrix, approvals, usage). Columns
    /// have text headers; rows are selectable; numbers are right-aligned
    /// tabular figures. Wide tables scroll sideways inside their panel.
    /// </summary>
    public sealed class DataTable : MonoBehaviour
    {
        private RectTransform _headerRow;
        private RectTransform _rowsRoot;
        private readonly System.Collections.Generic.List<RectTransform> _rows = new System.Collections.Generic.List<RectTransform>(16);

        public static DataTable Create(Transform parent, string name, Vector2 size)
        {
            var host = new GameObject(name, typeof(RectTransform));
            host.transform.SetParent(parent, false);
            var table = host.AddComponent<DataTable>();
            var rect = (RectTransform)host.transform;
            rect.sizeDelta = size;

            var header = new GameObject("Header", typeof(RectTransform));
            header.transform.SetParent(host.transform, false);
            table._headerRow = (RectTransform)header.transform;
            table._headerRow.sizeDelta = new Vector2(size.x, 26f);

            var rows = new GameObject("Rows", typeof(RectTransform));
            rows.transform.SetParent(host.transform, false);
            table._rowsRoot = (RectTransform)rows.transform;
            table._rowsRoot.anchoredPosition = new Vector2(0f, -26f);
            table._rowsRoot.sizeDelta = new Vector2(size.x, size.y - 26f);
            return table;
        }

        public void SetColumns(string[] headers, float[] widths)
        {
            if (_headerRow == null) return;
            for (int i = _headerRow.childCount - 1; i >= 0; i--)
            {
                Destroy(_headerRow.GetChild(i).gameObject);
            }
            if (headers == null) return;

            float x = 0f;
            for (int i = 0; i < headers.Length; i++)
            {
                float width = widths != null && i < widths.Length ? widths[i] : 120f;
                var label = UiFactory.Label(_headerRow, "col:" + headers[i], headers[i], "micro-label",
                    new Vector2(x + width * 0.5f, 0f), new Vector2(width, 24f));
                label.alignment = TextAlignmentOptions.Left;
                x += width;
            }
        }

        public void ClearRows()
        {
            for (int i = 0; i < _rows.Count; i++)
            {
                if (_rows[i] != null) Destroy(_rows[i].gameObject);
            }
            _rows.Clear();
        }

        /// <summary>Adds a row; cells are text (never color-only values).</summary>
        public void AddRow(string[] cells, float[] widths, Color? rowTint = null)
        {
            if (_rowsRoot == null || cells == null) return;

            var row = new GameObject("row" + _rows.Count, typeof(RectTransform));
            row.transform.SetParent(_rowsRoot, false);
            var rowRect = (RectTransform)row.transform;
            rowRect.sizeDelta = new Vector2(_rowsRoot.sizeDelta.x, 30f);
            rowRect.anchoredPosition = new Vector2(0f, -30f * _rows.Count);

            if (rowTint.HasValue)
            {
                UiFactory.Backing(row.transform, "RowTint", Vector2.zero, rowRect.sizeDelta,
                    ThemeManager.Instance.PanelMaterial);
            }

            float x = 0f;
            for (int i = 0; i < cells.Length; i++)
            {
                float width = widths != null && i < widths.Length ? widths[i] : 120f;
                bool numeric = i > 0 && float.TryParse(cells[i], out _);
                var label = UiFactory.Label(row.transform, "cell" + i, cells[i] ?? string.Empty, "body",
                    new Vector2(x + width * 0.5f, 0f), new Vector2(width - 8f, 26f));
                label.alignment = numeric ? TextAlignmentOptions.Right : TextAlignmentOptions.Left;
                x += width;
            }

            _rows.Add(rowRect);
        }

        public int RowCount => _rows.Count;
    }
}
