using System;
using System.Collections.Generic;
using Weft.Data;

namespace Weft.Domain
{
    /// <summary>Topology mirror of <c>computeTopology</c> in workflow.ts.</summary>
    public sealed class GraphTopology
    {
        public List<string> Roots = new List<string>(4);
        public List<string> Leaves = new List<string>(4);
        public Dictionary<string, int> Depths = new Dictionary<string, int>(16);
        public int MaxDepth;
        public List<string> CyclicNodeIds = new List<string>(4);
        public List<string> TopologicalOrder; // null when a cycle exists
    }

    /// <summary>
    /// Runtime graph wrapper: adjacency lookups and topology over a
    /// <see cref="WorkflowGraphDto"/>. Hot-path helpers avoid LINQ and
    /// allocations.
    /// </summary>
    public sealed class GraphModel
    {
        private readonly WorkflowGraphDto _graph;
        private readonly Dictionary<string, WorkflowNodeDto> _nodes;
        private readonly Dictionary<string, List<WorkflowEdgeDto>> _outgoing;
        private readonly Dictionary<string, List<WorkflowEdgeDto>> _incoming;
        private readonly GraphTopology _topology;

        public WorkflowGraphDto Graph { get { return _graph; } }
        public GraphTopology Topology { get { return _topology; } }

        public GraphModel(WorkflowGraphDto graph)
        {
            _graph = graph ?? new WorkflowGraphDto();
            _nodes = new Dictionary<string, WorkflowNodeDto>(_graph.nodes.Count, StringComparer.Ordinal);
            _outgoing = new Dictionary<string, List<WorkflowEdgeDto>>(StringComparer.Ordinal);
            _incoming = new Dictionary<string, List<WorkflowEdgeDto>>(StringComparer.Ordinal);

            for (int i = 0; i < _graph.nodes.Count; i++)
            {
                var node = _graph.nodes[i];
                if (node == null || string.IsNullOrEmpty(node.id)) continue;
                _nodes[node.id] = node;
            }
            for (int i = 0; i < _graph.edges.Count; i++)
            {
                var edge = _graph.edges[i];
                if (edge == null || string.IsNullOrEmpty(edge.id)) continue;
                if (!AddTo(_outgoing, edge.sourceId, edge)) continue;
                AddTo(_incoming, edge.targetId, edge);
            }

            _topology = ComputeTopology(_graph);
        }

        public WorkflowNodeDto Node(string id)
        {
            return id != null && _nodes.TryGetValue(id, out var node) ? node : null;
        }

        public int NodeCount => _nodes.Count;

        public IReadOnlyList<WorkflowEdgeDto> Outgoing(string id)
        {
            return _outgoing != null && id != null && _outgoing.TryGetValue(id, out var list) ? list : (IReadOnlyList<WorkflowEdgeDto>)Array.Empty<WorkflowEdgeDto>();
        }

        public IReadOnlyList<WorkflowEdgeDto> Incoming(string id)
        {
            return id != null && _incoming.TryGetValue(id, out var list) ? list : (IReadOnlyList<WorkflowEdgeDto>)Array.Empty<WorkflowEdgeDto>();
        }

        public IEnumerable<WorkflowNodeDto> Nodes => _nodes.Values;

        private static bool AddTo(Dictionary<string, List<WorkflowEdgeDto>> map, string key, WorkflowEdgeDto edge)
        {
            if (string.IsNullOrEmpty(key)) return false;
            if (!map.TryGetValue(key, out var list))
            {
                list = new List<WorkflowEdgeDto>(4);
                map[key] = list;
            }
            list.Add(edge);
            return true;
        }

        /// <summary>Mirrors computeTopology: Kahn order, depths, cycles.</summary>
        public static GraphTopology ComputeTopology(WorkflowGraphDto graph)
        {
            var topology = new GraphTopology();
            var nodes = graph != null ? graph.nodes : null;
            var edges = graph != null ? graph.edges : null;
            int nodeCount = nodes != null ? nodes.Count : 0;

            var ids = new HashSet<string>(nodeCount, StringComparer.Ordinal);
            var indegree = new Dictionary<string, int>(nodeCount, StringComparer.Ordinal);
            var adjacency = new Dictionary<string, List<string>>(nodeCount, StringComparer.Ordinal);

            for (int i = 0; i < nodeCount; i++)
            {
                var node = nodes[i];
                if (node == null || string.IsNullOrEmpty(node.id)) continue;
                ids.Add(node.id);
                indegree[node.id] = 0;
                adjacency[node.id] = new List<string>(4);
            }

            if (edges != null)
            {
                for (int i = 0; i < edges.Count; i++)
                {
                    var edge = edges[i];
                    if (edge == null) continue;
                    if (!ids.Contains(edge.sourceId) || !ids.Contains(edge.targetId)) continue;
                    adjacency[edge.sourceId].Add(edge.targetId);
                    indegree[edge.targetId] = indegree[edge.targetId] + 1;
                }
            }

            var queue = new Queue<string>(nodeCount);
            foreach (var pair in indegree)
            {
                if (pair.Value == 0) queue.Enqueue(pair.Key);
            }

            var order = new List<string>(nodeCount);
            var working = new Dictionary<string, int>(indegree, StringComparer.Ordinal);
            while (queue.Count > 0)
            {
                var id = queue.Dequeue();
                order.Add(id);
                var nexts = adjacency[id];
                for (int i = 0; i < nexts.Count; i++)
                {
                    var next = nexts[i];
                    int deg = working[next] - 1;
                    working[next] = deg;
                    if (deg == 0) queue.Enqueue(next);
                }
            }

            bool acyclic = order.Count == ids.Count;
            topology.TopologicalOrder = acyclic ? order : null;

            if (!acyclic)
            {
                // Nodes not in the order participate in a cycle.
                var ordered = new HashSet<string>(order, StringComparer.Ordinal);
                foreach (var id in ids)
                {
                    if (!ordered.Contains(id)) topology.CyclicNodeIds.Add(id);
                }
            }

            // Longest-path depth over the acyclic part (mirrors the TS helper).
            var depths = topology.Depths;
            for (int i = 0; i < order.Count; i++)
            {
                var id = order[i];
                var incoming = graph.edges;
                int depth = 0;
                if (incoming != null)
                {
                    for (int e = 0; e < incoming.Count; e++)
                    {
                        var edge = incoming[e];
                        if (edge == null || edge.targetId != id) continue;
                        int sourceDepth = depths.TryGetValue(edge.sourceId, out var d) ? d : 0;
                        if (sourceDepth + 1 > depth) depth = sourceDepth + 1;
                    }
                }
                depths[id] = depth;
                if (depth + 1 > topology.MaxDepth) topology.MaxDepth = depth + 1;
            }

            foreach (var pair in indegree)
            {
                if (pair.Value == 0) topology.Roots.Add(pair.Key);
            }
            foreach (var id in ids)
            {
                if (adjacency[id].Count == 0) topology.Leaves.Add(id);
            }

            return topology;
        }
    }
}
