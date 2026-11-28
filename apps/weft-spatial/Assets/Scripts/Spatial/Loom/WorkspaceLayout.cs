using UnityEngine;
using Weft.Materials;

namespace Weft.Spatial.Loom
{
    /// <summary>
    /// Workspace layout math: positions nodes along gently curved weave rows
    /// inside the workspace radius, spacing from tokens (nodeSpacingM), with
    /// row curvature so the surface reads as a loom, not a spreadsheet.
    /// </summary>
    public static class WorkspaceLayout
    {
        /// <summary>
        /// Places nodes by topological depth: rows front-to-back, columns
        /// left-to-right, wrapped into a shallow arc.
        /// </summary>
        public static Vector3[] LayoutDepthRows(int nodeCount, float spacingM, float workspaceRadiusM)
        {
            var tokens = DesignTokenImporter.GetOrFallback();
            spacingM = spacingM > 0f ? spacingM : tokens.NodeSpacingM;
            workspaceRadiusM = workspaceRadiusM > 0f ? workspaceRadiusM : tokens.WorkspaceRadiusM;

            var result = new Vector3[nodeCount];
            if (nodeCount == 0) return result;

            int columns = Mathf.Max(2, Mathf.CeilToInt(Mathf.Sqrt(nodeCount * 1.6f)));
            int rows = Mathf.CeilToInt(nodeCount / (float)columns);

            float rowHeight = spacingM * 0.9f;
            for (int i = 0; i < nodeCount; i++)
            {
                int row = i / columns;
                int col = i % columns;
                int inRow = Mathf.Min(columns, nodeCount - row * columns);
                float x = (col - (inRow - 1) * 0.5f) * spacingM;
                float y = 1.5f + (row - (rows - 1) * 0.5f) * rowHeight * -0.4f;
                // Arc: wrap columns along a shallow cylinder.
                float arc = (col / Mathf.Max(1f, columns - 1f) - 0.5f) * 2f;
                float z = -workspaceRadiusM * 0.35f + Mathf.Abs(arc) * workspaceRadiusM * 0.08f;
                result[i] = new Vector3(x, y, z);
            }
            return result;
        }

        /// <summary>Circular layout for agent groups (Foundry).</summary>
        public static Vector3[] LayoutRing(int count, float radiusM, float heightM)
        {
            var result = new Vector3[count];
            for (int i = 0; i < count; i++)
            {
                float angle = i / (float)Mathf.Max(1, count) * Mathf.PI * 2f;
                result[i] = new Vector3(Mathf.Cos(angle) * radiusM, heightM, Mathf.Sin(angle) * radiusM);
            }
            return result;
        }
    }
}
