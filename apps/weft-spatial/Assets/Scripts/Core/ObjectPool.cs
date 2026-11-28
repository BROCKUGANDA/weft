using System;
using System.Collections.Generic;

namespace Weft.Core
{
    /// <summary>
    /// Fixed-capacity object pool for class instances. Hot paths (filament
    /// spawning, envelope dispatch, tween allocation) must not allocate per
    /// frame; they rent from here instead.
    /// </summary>
    public sealed class ObjectPool<T> where T : class
    {
        private readonly Func<T> _factory;
        private readonly Action<T> _reset;
        private readonly int _maxIdle;
        private readonly Stack<T> _idle;

        public int RentedCount { get; private set; }
        public int IdleCount => _idle.Count;

        public ObjectPool(Func<T> factory, Action<T> reset = null, int initialCapacity = 8, int maxIdle = 64)
        {
            _factory = factory ?? throw new ArgumentNullException(nameof(factory));
            _reset = reset;
            _maxIdle = maxIdle;
            _idle = new Stack<T>(initialCapacity);
        }

        public T Rent()
        {
            RentedCount++;
            if (_idle.Count > 0)
            {
                var item = _idle.Pop();
                _reset?.Invoke(item);
                return item;
            }
            return _factory();
        }

        public void Return(T item)
        {
            if (item == null) return;
            if (_idle.Count < _maxIdle)
            {
                _idle.Push(item);
            }
            RentedCount = Math.Max(0, RentedCount - 1);
        }
    }
}
