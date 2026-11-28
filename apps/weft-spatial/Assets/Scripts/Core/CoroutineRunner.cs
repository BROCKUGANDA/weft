using System;
using System.Collections;
using System.Collections.Concurrent;
using UnityEngine;

namespace Weft.Core
{
    /// <summary>
    /// Single MonoBehaviour that runs coroutines for plain-C# services and a
    /// thread-safe main-thread message pump for background threads (WebSocket
    /// receive loop, UnityWebRequest continuations).
    /// </summary>
    public sealed class CoroutineRunner : MonoBehaviour
    {
        private static CoroutineRunner _instance;
        private ConcurrentQueue<Action> _queue;
        private bool _quitting;

        public static bool HasRunner => _instance != null;

        public static CoroutineRunner Instance
        {
            get
            {
                if (_instance == null && !_quitting)
                {
                    var go = new GameObject("[WeftCoroutineRunner]");
                    DontDestroyOnLoad(go);
                    _instance = go.AddComponent<CoroutineRunner>();
                }
                return _instance;
            }
        }

        private void Awake()
        {
            _queue = new ConcurrentQueue<Action>();
            if (_instance != null && _instance != this)
            {
                Destroy(gameObject);
                return;
            }
            _instance = this;
        }

        /// <summary>Thread-safe. Queues an action for the next main-thread Update.</summary>
        public void Post(Action action)
        {
            if (action == null) return;
            var q = _queue;
            if (q == null) return;
            q.Enqueue(action);
        }

        public new Coroutine Run(IEnumerator routine)
        {
            return StartCoroutine(routine);
        }

        private void Update()
        {
            var q = _queue;
            if (q == null) return;
            while (q.TryDequeue(out var action))
            {
                try
                {
                    action();
                }
                catch (Exception ex)
                {
                    // Rule: one component's failure never crashes another.
                    UnityEngine.Debug.LogException(ex);
                }
            }
        }

        private void OnApplicationQuit()
        {
            _quitting = true;
        }

        private void OnDestroy()
        {
            if (_instance == this) _instance = null;
        }
    }
}
