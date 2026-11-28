using System;

namespace Weft.Core
{
    /// <summary>Mirrors <c>CONNECTIVITY_STATES</c> in @weft/shared-types ids.ts.</summary>
    public enum WeftConnectivityState
    {
        Connected,
        Degraded,
        Reconnecting,
        Offline,
        BackendUnavailable,
        ProviderUnavailable,
        ConnectorUnavailable,
        PartialSync,
        AuthExpired
    }

    /// <summary>
    /// Tracks the platform connectivity vocabulary and notifies listeners.
    /// Never guesses upward: state only moves to Connected on a real success
    /// signal (API ack or stream subscribe confirmation).
    /// </summary>
    public sealed class ConnectivityMonitor
    {
        private WeftConnectivityState _state = WeftConnectivityState.Offline;

        public event Action<WeftConnectivityState> Changed;

        public WeftConnectivityState Current
        {
            get { return _state; }
        }

        public void Set(WeftConnectivityState state)
        {
            if (_state == state) return;
            _state = state;
            var handler = Changed;
            if (handler != null) handler(state);
        }

        public bool IsLive =>
            _state == WeftConnectivityState.Connected ||
            _state == WeftConnectivityState.Degraded ||
            _state == WeftConnectivityState.PartialSync;

        public string ToLabel(WeftConnectivityState state)
        {
            switch (state)
            {
                case WeftConnectivityState.Connected: return "Connected";
                case WeftConnectivityState.Degraded: return "Degraded";
                case WeftConnectivityState.Reconnecting: return "Reconnecting";
                case WeftConnectivityState.Offline: return "Offline";
                case WeftConnectivityState.BackendUnavailable: return "Backend unavailable";
                case WeftConnectivityState.ProviderUnavailable: return "Model provider unavailable";
                case WeftConnectivityState.ConnectorUnavailable: return "Connector unavailable";
                case WeftConnectivityState.PartialSync: return "Partial sync";
                case WeftConnectivityState.AuthExpired: return "Session expired";
                default: return state.ToString();
            }
        }
    }
}
