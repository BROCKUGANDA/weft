using System;
using System.Collections.Generic;

namespace Weft.Core
{
    /// <summary>
    /// Minimal service registry. The spatial app has a small, fixed service set;
    /// this avoids singletons everywhere while keeping the dependency graph
    /// explicit and test-replaceable.
    /// </summary>
    public static class ServiceLocator
    {
        private static readonly object Gate = new object();
        private static Dictionary<Type, object> _services;

        public static void Register<T>(T service) where T : class
        {
            if (service == null) return;
            lock (Gate)
            {
                if (_services == null) _services = new Dictionary<Type, object>(8);
                _services[typeof(T)] = service;
            }
        }

        public static T Get<T>() where T : class
        {
            return TryGet<T>(out var service) ? service : null;
        }

        public static bool TryGet<T>(out T service) where T : class
        {
            lock (Gate)
            {
                if (_services != null && _services.TryGetValue(typeof(T), out var raw) && raw is T typed)
                {
                    service = typed;
                    return true;
                }
            }
            service = null;
            return false;
        }

        public static void Unregister<T>() where T : class
        {
            lock (Gate)
            {
                _services?.Remove(typeof(T));
            }
        }

        /// <summary>Clears every registration. Used by tests and domain reload.</summary>
        public static void Reset()
        {
            lock (Gate)
            {
                _services = null;
            }
        }
    }
}
